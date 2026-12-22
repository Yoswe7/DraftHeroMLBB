import { describe, expect, it } from 'vitest';
import { buildBackupPayload, validateBackupPayload } from './backup.js';

function makeValidCollections() {
  const ts = '2026-12-22T00:00:00.000Z';
  return {
    teams: [{ id: 't1', name: 'ONIC', createdAt: ts, updatedAt: ts, deletedAt: null, syncState: 'local', shareMode: 'private' }],
    players: [{ id: 'p1', teamId: 't1', ign: 'Kairi', lane: 'Jungle', createdAt: ts, updatedAt: ts, deletedAt: null, syncState: 'local' }],
    hero_stats: [{ id: 'hs1', teamId: 't1', playerId: 'p1', heroId: 'fanny', manualGames: 5, manualWins: 4, createdAt: ts, updatedAt: ts, deletedAt: null, syncState: 'local' }],
    matches: [{ id: 'm1', teamId: 't1', playedAt: ts, result: 'win', side: 'blue', scoutedBans: [], opponentBans: [], createdAt: ts, updatedAt: ts, deletedAt: null, syncState: 'local' }],
    match_picks: [{ id: 'mp1', teamId: 't1', matchId: 'm1', playerId: 'p1', heroId: 'hayabusa', createdAt: ts, updatedAt: ts, deletedAt: null, syncState: 'local' }],
  };
}

describe('backup build & validate', () => {
  it('round-trips a valid payload as object and JSON string', () => {
    const payload = buildBackupPayload(makeValidCollections());
    expect(payload.app).toBe('mlbb-scout');
    expect(payload.version).toBe(1);
    expect(typeof payload.exportedAt).toBe('string');

    expect(validateBackupPayload(payload)).toEqual({ ok: true, payload });
    expect(validateBackupPayload(JSON.stringify(payload))).toEqual({ ok: true, payload });
  });

  it('rejects corrupt JSON, wrong app, unsupported version, and missing data arrays', () => {
    expect(validateBackupPayload('{bad json').ok).toBe(false);
    expect(validateBackupPayload(null).ok).toBe(false);
    expect(validateBackupPayload([]).ok).toBe(false);

    const wrongApp = { ...buildBackupPayload(makeValidCollections()), app: 'other-app' };
    expect(validateBackupPayload(wrongApp).ok).toBe(false);

    const wrongVersion = { ...buildBackupPayload(makeValidCollections()), version: 99 };
    expect(validateBackupPayload(wrongVersion).ok).toBe(false);

    const missingData = { app: 'mlbb-scout', version: 1 };
    expect(validateBackupPayload(missingData).ok).toBe(false);

    const partialData = buildBackupPayload(makeValidCollections());
    delete partialData.data.match_picks;
    expect(validateBackupPayload(partialData).ok).toBe(false);
  });

  it('rejects missing required fields and invalid match results', () => {
    const missingTeamId = makeValidCollections();
    missingTeamId.players[0].teamId = '';
    expect(validateBackupPayload(buildBackupPayload(missingTeamId)).ok).toBe(false);

    const missingId = makeValidCollections();
    delete missingId.teams[0].id;
    expect(validateBackupPayload(buildBackupPayload(missingId)).ok).toBe(false);

    const badResult = makeValidCollections();
    badResult.matches[0].result = 'draw';
    expect(validateBackupPayload(buildBackupPayload(badResult)).ok).toBe(false);
  });

  it('rejects orphaned child records and cross-team mismatches', () => {
    const orphanPlayer = makeValidCollections();
    orphanPlayer.players[0].teamId = 'missing-team';
    expect(validateBackupPayload(buildBackupPayload(orphanPlayer)).ok).toBe(false);

    const orphanHeroStatPlayer = makeValidCollections();
    orphanHeroStatPlayer.hero_stats[0].playerId = 'missing-player';
    expect(validateBackupPayload(buildBackupPayload(orphanHeroStatPlayer)).ok).toBe(false);

    const orphanHeroStatTeam = makeValidCollections();
    orphanHeroStatTeam.hero_stats[0].teamId = 'missing-team';
    expect(validateBackupPayload(buildBackupPayload(orphanHeroStatTeam)).ok).toBe(false);

    const orphanPickMatch = makeValidCollections();
    orphanPickMatch.match_picks[0].matchId = 'missing-match';
    expect(validateBackupPayload(buildBackupPayload(orphanPickMatch)).ok).toBe(false);

    const orphanPickPlayer = makeValidCollections();
    orphanPickPlayer.match_picks[0].playerId = 'missing-player';
    expect(validateBackupPayload(buildBackupPayload(orphanPickPlayer)).ok).toBe(false);

    const crossTeam = makeValidCollections();
    crossTeam.teams.push({
      id: 't2',
      name: 'TLID',
      createdAt: '2026-12-22T00:00:00.000Z',
      updatedAt: '2026-12-22T00:00:00.000Z',
      deletedAt: null,
      syncState: 'local',
      shareMode: 'private',
    });
    crossTeam.hero_stats[0].teamId = 't2';
    expect(validateBackupPayload(buildBackupPayload(crossTeam)).ok).toBe(false);
  });

  it('rejects duplicate IDs within the same table', () => {
    const dup = makeValidCollections();
    dup.players.push({ ...dup.players[0] });
    expect(validateBackupPayload(buildBackupPayload(dup)).ok).toBe(false);
  });
});
