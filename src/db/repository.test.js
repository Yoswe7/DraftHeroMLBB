import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { computePlayerHeroPool } from '../domain/stats.js';
import { createId } from '../domain/types.js';
import { createRepository } from './repository.js';
import { createScoutDb } from './schema.js';

let testDb;
let repo;

beforeEach(() => {
  testDb = createScoutDb(`test-${createId()}`);
  repo = createRepository(testDb);
});

afterEach(async () => {
  await testDb.delete();
});

async function seedTeamWithPlayer(ign = 'Kairi', lane = 'Jungle') {
  const team = await repo.createTeam({ name: 'ONIC PH', tag: 'ONIC', region: 'PH', notes: 'Aggressive early' });
  const player = await repo.savePlayer({ teamId: team.id, ign, lane });
  return { team, player };
}

describe('repository teams & players', () => {
  it('creates, updates, and soft-deletes a team with cascaded tombstones and draft_state cleanup', async () => {
    const team = await repo.createTeam({ name: 'Echo', tag: 'ECH', region: 'PH' });
    expect(team.id).toBeTruthy();
    expect(team.shareMode).toBe('private');
    expect(team.shareToken).toBeNull();
    expect(team.shareTokenVersion).toBe(0);
    expect(team.ownerId).toBeNull();
    expect(team.syncState).toBe('local');
    expect(team.deletedAt).toBeNull();

    const updated = await repo.updateTeam(team.id, { notes: 'Watch Fanny ban', shareMode: 'cloud_private' });
    expect(updated.notes).toBe('Watch Fanny ban');
    expect(updated.syncState).toBe('pending');

    const player = await repo.savePlayer({ teamId: team.id, ign: 'KarlTzy', lane: 'Jungle' });
    const stat = await repo.upsertHeroStat({
      teamId: team.id,
      playerId: player.id,
      heroId: 'fanny',
      manualGames: 5,
      manualWins: 4,
    });
    const { match, picks } = await repo.saveMatchWithPicks(
      { teamId: team.id, result: 'win', side: 'blue', opponentLabel: 'BLCK' },
      [{ playerId: player.id, heroId: 'ling' }],
    );
    await repo.toggleDraftBan(team.id, 'fanny');
    expect(await testDb.draft_state.get(team.id)).toBeDefined();

    await repo.softDeleteTeam(team.id);

    expect((await testDb.teams.get(team.id)).deletedAt).not.toBeNull();
    expect((await testDb.players.get(player.id)).deletedAt).not.toBeNull();
    expect((await testDb.hero_stats.get(stat.id)).deletedAt).not.toBeNull();
    expect((await testDb.matches.get(match.id)).deletedAt).not.toBeNull();
    expect((await testDb.match_picks.get(picks[0].id)).deletedAt).not.toBeNull();
    expect(await testDb.draft_state.get(team.id)).toBeUndefined();
  });

  it('saves, updates, and soft-deletes a player cascading tombstones to hero_stats and match_picks', async () => {
    const { team, player } = await seedTeamWithPlayer('Sanford', 'EXP');
    const updated = await repo.savePlayer({
      id: player.id,
      teamId: team.id,
      ign: 'Sanford',
      lane: 'EXP',
      totalGamesOverride: 12,
      notes: 'Yu Zhong priority',
    });
    expect(updated.totalGamesOverride).toBe(12);
    expect(updated.notes).toBe('Yu Zhong priority');

    const stat = await repo.upsertHeroStat({
      teamId: team.id,
      playerId: player.id,
      heroId: 'yu-zhong',
      manualGames: 4,
      manualWins: 3,
      comfortTier: 'signature',
    });
    const { picks } = await repo.saveMatchWithPicks(
      { teamId: team.id, result: 'loss', side: 'red' },
      [{ playerId: player.id, heroId: 'arlott' }],
    );

    await repo.softDeletePlayer(player.id);

    expect((await testDb.players.get(player.id)).deletedAt).not.toBeNull();
    expect((await testDb.hero_stats.get(stat.id)).deletedAt).not.toBeNull();
    expect((await testDb.match_picks.get(picks[0].id)).deletedAt).not.toBeNull();
  });
});

describe('repository hero_stats', () => {
  it('clamps manualWins <= manualGames and negatives to 0 in upsertHeroStat', async () => {
    const { team, player } = await seedTeamWithPlayer();

    const overClamped = await repo.upsertHeroStat({
      teamId: team.id,
      playerId: player.id,
      heroId: 'hayabusa',
      manualGames: 3,
      manualWins: 9,
    });
    expect(overClamped.manualGames).toBe(3);
    expect(overClamped.manualWins).toBe(3);

    const negClamped = await repo.upsertHeroStat({
      teamId: team.id,
      playerId: player.id,
      heroId: 'ling',
      manualGames: -4,
      manualWins: -2,
    });
    expect(negClamped.manualGames).toBe(0);
    expect(negClamped.manualWins).toBe(0);
  });

  it('creates missing row and increments counts atomically in adjustHeroStatDelta', async () => {
    const { team, player } = await seedTeamWithPlayer();

    const first = await repo.adjustHeroStatDelta(team.id, player.id, 'fanny', true);
    expect(first.manualGames).toBe(1);
    expect(first.manualWins).toBe(1);

    const second = await repo.adjustHeroStatDelta(team.id, player.id, 'fanny', false);
    expect(second.id).toBe(first.id);
    expect(second.manualGames).toBe(2);
    expect(second.manualWins).toBe(1);

    const third = await repo.adjustHeroStatDelta(team.id, player.id, 'fanny', true);
    expect(third.manualGames).toBe(3);
    expect(third.manualWins).toBe(2);
  });

  it('revives tombstoned (playerId, heroId) rows cleanly via upsertHeroStat and adjustHeroStatDelta', async () => {
    const { team, player } = await seedTeamWithPlayer();

    // Path 1: revive via upsertHeroStat
    const original = await repo.upsertHeroStat({
      teamId: team.id,
      playerId: player.id,
      heroId: 'benedetta',
      manualGames: 10,
      manualWins: 8,
      comfortTier: 'signature',
      note: 'old note',
    });
    await repo.softDeleteHeroStat(original.id);
    expect((await testDb.hero_stats.get(original.id)).deletedAt).not.toBeNull();

    const revivedUpsert = await repo.upsertHeroStat({
      teamId: team.id,
      playerId: player.id,
      heroId: 'benedetta',
      manualGames: 2,
      manualWins: 1,
    });
    expect(revivedUpsert.id).toBe(original.id);
    expect(revivedUpsert.deletedAt).toBeNull();
    expect(revivedUpsert.manualGames).toBe(2);
    expect(revivedUpsert.manualWins).toBe(1);
    expect(revivedUpsert.comfortTier).toBeNull();
    expect(revivedUpsert.note).toBe('');
    expect(await testDb.hero_stats.where('[playerId+heroId]').equals([player.id, 'benedetta']).count()).toBe(1);

    // Path 2: revive via adjustHeroStatDelta
    await repo.softDeleteHeroStat(revivedUpsert.id);
    const revivedDelta = await repo.adjustHeroStatDelta(team.id, player.id, 'benedetta', false);
    expect(revivedDelta.id).toBe(original.id);
    expect(revivedDelta.deletedAt).toBeNull();
    expect(revivedDelta.manualGames).toBe(1);
    expect(revivedDelta.manualWins).toBe(0);
    expect(revivedDelta.comfortTier).toBeNull();
    expect(revivedDelta.note).toBe('');
    expect(await testDb.hero_stats.where('[playerId+heroId]').equals([player.id, 'benedetta']).count()).toBe(1);
  });
});

describe('repository matches & match_picks', () => {
  it('tombstones replaced/removed picks on edit and cascades softDeleteMatch without altering manual stats', async () => {
    const { team, player } = await seedTeamWithPlayer('Super Marco', 'Gold');
    const player2 = await repo.savePlayer({ teamId: team.id, ign: 'Oheb', lane: 'Sub' });

    const manual = await repo.upsertHeroStat({
      teamId: team.id,
      playerId: player.id,
      heroId: 'beatrix',
      manualGames: 3,
      manualWins: 2,
    });

    const { match, picks: initialPicks } = await repo.saveMatchWithPicks(
      {
        teamId: team.id,
        playedAt: '2026-12-20T12:00:00.000Z',
        opponentLabel: 'TLPH',
        result: 'win',
        side: 'blue',
        scoutedBans: ['fanny', 'ling'],
        opponentBans: ['beatrix'],
      },
      [
        { playerId: player.id, heroId: 'beatrix' },
        { playerId: player2.id, heroId: 'claude' },
      ],
    );
    expect(initialPicks).toHaveLength(2);

    // Edit match: swap player1 beatrix -> harith, remove player2 pick entirely
    const { match: editedMatch } = await repo.saveMatchWithPicks(
      {
        id: match.id,
        teamId: team.id,
        result: 'win',
        side: 'red',
      },
      [{ playerId: player.id, heroId: 'harith' }],
    );
    expect(editedMatch.side).toBe('red');
    expect(editedMatch.scoutedBans).toEqual(['fanny', 'ling']);

    const allPicksAfterEdit = await testDb.match_picks.where('matchId').equals(match.id).toArray();
    const beatrixPick = allPicksAfterEdit.find((p) => p.heroId === 'beatrix');
    const claudePick = allPicksAfterEdit.find((p) => p.heroId === 'claude');
    const harithPick = allPicksAfterEdit.find((p) => p.heroId === 'harith');
    expect(beatrixPick.deletedAt).not.toBeNull();
    expect(claudePick.deletedAt).not.toBeNull();
    expect(harithPick.deletedAt).toBeNull();

    const poolAfterEdit = computePlayerHeroPool(
      player,
      await testDb.hero_stats.toArray(),
      await testDb.matches.toArray(),
      await testDb.match_picks.toArray(),
    );
    const beatrixRow = poolAfterEdit.heroes.find((h) => h.heroId === 'beatrix');
    const harithRow = poolAfterEdit.heroes.find((h) => h.heroId === 'harith');
    expect(beatrixRow.manualGames).toBe(3);
    expect(beatrixRow.loggedGames).toBe(0);
    expect(harithRow.loggedGames).toBe(1);
    expect(harithRow.loggedWins).toBe(1);

    // Soft-delete match cascades tombstone to remaining pick, manual stats untouched
    await repo.softDeleteMatch(match.id);
    expect((await testDb.matches.get(match.id)).deletedAt).not.toBeNull();
    expect((await testDb.match_picks.get(harithPick.id)).deletedAt).not.toBeNull();

    const manualAfterDelete = await testDb.hero_stats.get(manual.id);
    expect(manualAfterDelete.manualGames).toBe(3);
    expect(manualAfterDelete.manualWins).toBe(2);
  });
});

describe('repository draft_state', () => {
  it('enforces 3-way mutual exclusivity across ban, ours, enemy and clears on reset', async () => {
    const team = await repo.createTeam({ name: 'Falcon' });

    let state = await repo.toggleDraftBan(team.id, 'fanny');
    expect(state.bannedHeroIds).toEqual(['fanny']);
    expect(state.ourPickedHeroIds).toEqual([]);
    expect(state.enemyPickedHeroIds).toEqual([]);

    state = await repo.toggleDraftOurPick(team.id, 'fanny');
    expect(state.bannedHeroIds).toEqual([]);
    expect(state.ourPickedHeroIds).toEqual(['fanny']);
    expect(state.enemyPickedHeroIds).toEqual([]);

    state = await repo.toggleDraftEnemyPick(team.id, 'fanny');
    expect(state.bannedHeroIds).toEqual([]);
    expect(state.ourPickedHeroIds).toEqual([]);
    expect(state.enemyPickedHeroIds).toEqual(['fanny']);

    // Toggling the active bucket removes it cleanly
    state = await repo.toggleDraftEnemyPick(team.id, 'fanny');
    expect(state.enemyPickedHeroIds).toEqual([]);

    await repo.toggleDraftBan(team.id, 'ling');
    await repo.toggleDraftOurPick(team.id, 'mathilda');
    await repo.toggleDraftEnemyPick(team.id, 'beatrix');

    const reset = await repo.resetDraftState(team.id);
    expect(reset.bannedHeroIds).toEqual([]);
    expect(reset.ourPickedHeroIds).toEqual([]);
    expect(reset.enemyPickedHeroIds).toEqual([]);
  });
});

describe('repository backup export/import & storage stats', () => {
  it('rejects corrupt, invalid, and orphaned JSON atomically without mutating DB', async () => {
    const { team } = await seedTeamWithPlayer();

    const corrupt = await repo.importBackupData('{not valid json');
    expect(corrupt.ok).toBe(false);

    const orphaned = await repo.importBackupData(
      JSON.stringify({
        app: 'mlbb-scout',
        version: 1,
        exportedAt: '2026-12-22T00:00:00.000Z',
        data: {
          teams: [],
          players: [{ id: 'p-orphan', teamId: 'missing-team', ign: 'Ghost', lane: 'Mid' }],
          hero_stats: [],
          matches: [],
          match_picks: [],
        },
      }),
    );
    expect(orphaned.ok).toBe(false);

    const wrongVersion = await repo.importBackupData(
      JSON.stringify({
        app: 'mlbb-scout',
        version: 99,
        exportedAt: '2026-12-22T00:00:00.000Z',
        data: { teams: [], players: [], hero_stats: [], matches: [], match_picks: [] },
      }),
    );
    expect(wrongVersion.ok).toBe(false);

    expect(await testDb.teams.count()).toBe(1);
    expect((await testDb.teams.get(team.id)).name).toBe('ONIC PH');
    expect(await testDb.players.count()).toBe(1);
  });

  it('imports idempotently, skips older timestamps unless force=true, and preserves tombstones', async () => {
    const { team, player } = await seedTeamWithPlayer();
    const deletedStat = await repo.upsertHeroStat({
      teamId: team.id,
      playerId: player.id,
      heroId: 'nolan',
      manualGames: 2,
      manualWins: 1,
    });
    await repo.softDeleteHeroStat(deletedStat.id);

    const backup = await repo.exportBackupData();
    const raw = JSON.stringify(backup);

    // Import into a brand new DB
    const targetDb = createScoutDb(`target-${createId()}`);
    const targetRepo = createRepository(targetDb);
    try {
      const first = await targetRepo.importBackupData(raw);
      expect(first.ok).toBe(true);
      expect(first.counts).toEqual({ inserted: 3, updated: 0, skippedOlder: 0 });
      expect((await targetDb.hero_stats.get(deletedStat.id)).deletedAt).not.toBeNull();

      // Re-importing same backup is idempotent (zero duplicates)
      const second = await targetRepo.importBackupData(raw);
      expect(second.ok).toBe(true);
      expect(second.counts).toEqual({ inserted: 0, updated: 3, skippedOlder: 0 });
      expect(await targetDb.teams.count()).toBe(1);
      expect(await targetDb.players.count()).toBe(1);
      expect(await targetDb.hero_stats.count()).toBe(1);

      // Make target team newer than backup
      const futureIso = '2099-01-01T00:00:00.000Z';
      const localTeam = await targetDb.teams.get(team.id);
      await targetDb.teams.put({ ...localTeam, name: 'Local Newer', updatedAt: futureIso });

      const skipped = await targetRepo.importBackupData(raw);
      expect(skipped.ok).toBe(true);
      expect(skipped.counts.skippedOlder).toBe(1);
      expect((await targetDb.teams.get(team.id)).name).toBe('Local Newer');

      // force: true overwrites older timestamp
      const forced = await targetRepo.importBackupData(raw, { force: true });
      expect(forced.ok).toBe(true);
      expect(forced.counts.skippedOlder).toBe(0);
      expect((await targetDb.teams.get(team.id)).name).toBe('ONIC PH');
    } finally {
      await targetDb.delete();
    }
  });

  it('counts only active non-deleted rows in getStorageStats plus total outbox entries', async () => {
    const { team, player } = await seedTeamWithPlayer();
    await repo.upsertHeroStat({ teamId: team.id, playerId: player.id, heroId: 'ling', manualGames: 2, manualWins: 2 });
    const delStat = await repo.upsertHeroStat({
      teamId: team.id,
      playerId: player.id,
      heroId: 'fanny',
      manualGames: 1,
      manualWins: 0,
    });
    await repo.softDeleteHeroStat(delStat.id);
    await repo.saveMatchWithPicks({ teamId: team.id, result: 'win' }, [{ playerId: player.id, heroId: 'ling' }]);
    const delMatch = await repo.saveMatchWithPicks({ teamId: team.id, result: 'loss' }, []);
    await repo.softDeleteMatch(delMatch.match.id);

    await testDb.sync_outbox.put({
      id: createId(),
      teamId: team.id,
      entityType: 'teams',
      entityId: team.id,
      createdAt: '2026-12-22T00:00:00.000Z',
    });

    const stats = await repo.getStorageStats();
    expect(stats).toEqual({
      teamCount: 1,
      playerCount: 1,
      matchCount: 1,
      heroStatCount: 1,
      outboxCount: 1,
    });
  });
});
