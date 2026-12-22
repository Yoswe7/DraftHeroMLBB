import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRepository } from '../db/repository.js';
import { createScoutDb } from '../db/schema.js';
import { createId } from '../domain/types.js';
import { REMOTE_SELECT_COLUMNS, fromRemoteRow, toRemoteRow } from './mappers.js';
import { getSupabaseKeyType, isSupabaseConfigured } from './supabaseClient.js';
import {
  computeBackoffMs,
  createSyncEngine,
  isRevocationError,
} from './syncEngine.js';

let testDb;
let repo;

beforeEach(() => {
  testDb = createScoutDb(`sync-test-${createId()}`);
  repo = createRepository(testDb);
});

afterEach(async () => {
  await testDb.delete();
});

function createMockSupabase({ upsertImpl, updateImpl, selectImpl } = {}) {
  const calls = { upserts: [], updates: [], selects: [] };

  function makeWriteResult(getResult) {
    const promise = Promise.resolve(getResult());
    const builder = {
      select() {
        return {
          maybeSingle() {
            return promise.then((res) => {
              if (res?.error) return { data: null, error: res.error };
              const row = Array.isArray(res?.data) ? res.data[0] ?? null : res?.data ?? null;
              return { data: row, error: null };
            });
          },
        };
      },
      then(resolve, reject) {
        return promise.then(resolve, reject);
      },
    };
    return builder;
  }

  return {
    calls,
    from(table) {
      return {
        upsert(row, opts) {
          calls.upserts.push({ table, row, opts });
          return makeWriteResult(() =>
            upsertImpl ? upsertImpl(table, row, opts) : { data: [row], error: null },
          );
        },
        update(patch) {
          const filters = {};
          const builder = {
            eq(col, val) {
              filters[`eq:${col}`] = val;
              return builder;
            },
            select() {
              return {
                maybeSingle() {
                  calls.updates.push({ table, patch, filters });
                  const res = updateImpl
                    ? updateImpl(table, patch, filters)
                    : { data: patch, error: null };
                  return Promise.resolve(res).then((out) => {
                    if (out?.error) return { data: null, error: out.error };
                    const row = Array.isArray(out?.data) ? out.data[0] ?? null : out?.data ?? null;
                    return { data: row, error: null };
                  });
                },
              };
            },
          };
          return builder;
        },
        select(columns) {
          const filters = {};
          const query = {
            eq(col, val) {
              filters[`eq:${col}`] = val;
              return query;
            },
            gt(col, val) {
              filters[`gt:${col}`] = val;
              return query;
            },
            then(resolve, reject) {
              calls.selects.push({ table, columns, filters });
              const result = selectImpl
                ? selectImpl(table, columns, filters)
                : { data: [], error: null };
              return Promise.resolve(result).then(resolve, reject);
            },
          };
          return query;
        },
      };
    },
    channel() {
      const ch = {
        on() {
          return ch;
        },
        subscribe() {
          return ch;
        },
      };
      return ch;
    },
    removeChannel() {},
  };
}

describe('supabaseClient env handling', () => {
  it('reports unconfigured cleanly when env vars are missing', () => {
    expect(isSupabaseConfigured()).toBe(false);
    expect(getSupabaseKeyType()).toBe('none');
  });
});

describe('mappers round-trip', () => {
  const ts = '2026-12-22T12:00:00.000Z';
  const fixtures = {
    teams: {
      id: 'team-1',
      name: 'ONIC PH',
      tag: 'ONIC',
      region: 'PH',
      notes: 'Fast tempo',
      ownerId: 'user-1',
      shareMode: 'cloud_private',
      shareToken: 'tok-123',
      shareTokenVersion: 2,
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
      syncState: 'pending',
    },
    players: {
      id: 'player-1',
      teamId: 'team-1',
      ign: 'Kairi',
      lane: 'Jungle',
      totalGamesOverride: 20,
      notes: 'Assassin main',
      sortOrder: 1,
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
      syncState: 'pending',
    },
    hero_stats: {
      id: 'stat-1',
      teamId: 'team-1',
      playerId: 'player-1',
      heroId: 'fanny',
      manualGames: 10,
      manualWins: 8,
      comfortTier: 'signature',
      note: 'First-phase ban',
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
      syncState: 'pending',
    },
    matches: {
      id: 'match-1',
      teamId: 'team-1',
      playedAt: ts,
      opponentLabel: 'TLPH',
      result: 'win',
      side: 'blue',
      scoutedBans: ['ling', 'hayabusa'],
      opponentBans: ['fanny'],
      notes: 'Game 1',
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
      syncState: 'pending',
    },
    match_picks: {
      id: 'pick-1',
      teamId: 'team-1',
      matchId: 'match-1',
      playerId: 'player-1',
      heroId: 'fanny',
      kills: 9,
      deaths: 1,
      assists: 7,
      notes: 'MVP',
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
      syncState: 'pending',
    },
  };

  it.each(Object.keys(fixtures))('maps %s to snake_case without syncState and back', (table) => {
    const local = fixtures[table];
    const remote = toRemoteRow(table, local);
    expect(remote).not.toHaveProperty('syncState');
    expect(remote).not.toHaveProperty('sync_state');
    expect(REMOTE_SELECT_COLUMNS[table]).toContain('updated_at');

    const roundTripped = fromRemoteRow(table, remote, 'synced');
    expect(roundTripped).toEqual({ ...local, syncState: 'synced' });
  });
});

describe('sync helper functions', () => {
  it('detects revocation errors accurately and computes capped exponential backoff', () => {
    expect(isRevocationError({ status: 401 })).toBe(true);
    expect(isRevocationError({ status: 403 })).toBe(true);
    expect(isRevocationError({ code: '42501', message: 'permission denied' })).toBe(true);
    expect(isRevocationError({ code: 'PGRST301' })).toBe(true);
    expect(isRevocationError({ message: 'SIGN_IN_REQUIRED' })).toBe(true);
    expect(isRevocationError({ message: 'Share link revoked' })).toBe(true);
    expect(isRevocationError({ message: 'Failed to fetch' })).toBe(false);
    expect(isRevocationError(null)).toBe(false);

    expect(computeBackoffMs(0)).toBe(1000);
    expect(computeBackoffMs(1)).toBe(2000);
    expect(computeBackoffMs(2)).toBe(4000);
    expect(computeBackoffMs(6)).toBe(60_000);
    expect(computeBackoffMs(12)).toBe(60_000);
  });
});

describe('repository auto-enqueue & coalescing', () => {
  it('never enqueues private or revoked teams, and coalesces rapid cloud updates', async () => {
    const privTeam = await repo.createTeam({ name: 'Private Squad' });
    const privPlayer = await repo.savePlayer({ teamId: privTeam.id, ign: 'Solo', lane: 'Mid' });
    await repo.adjustHeroStatDelta(privTeam.id, privPlayer.id, 'yve', true);
    await repo.toggleDraftBan(privTeam.id, 'fanny');
    expect(await testDb.sync_outbox.count()).toBe(0);

    const cloudTeam = await repo.createTeam({ name: 'Cloud Squad' });
    await repo.updateTeam(cloudTeam.id, { shareMode: 'cloud_private' });
    const player = await repo.savePlayer({ teamId: cloudTeam.id, ign: 'Kairi', lane: 'Jungle' });
    await repo.adjustHeroStatDelta(cloudTeam.id, player.id, 'fanny', true);
    await repo.adjustHeroStatDelta(cloudTeam.id, player.id, 'fanny', true);
    await repo.adjustHeroStatDelta(cloudTeam.id, player.id, 'fanny', false);

    const outbox = await testDb.sync_outbox.toArray();
    const statEntries = outbox.filter((e) => e.entityType === 'hero_stats');
    expect(statEntries).toHaveLength(1);
    expect(statEntries[0].payload.manualGames).toBe(3);
    expect(statEntries[0].payload.manualWins).toBe(2);

    // Revoked team stops enqueueing on subsequent edits
    await testDb.teams.put({ ...cloudTeam, shareMode: 'link_editor', syncState: 'revoked' });
    const beforeCount = await testDb.sync_outbox.count();
    await repo.updateTeam(cloudTeam.id, { notes: 'Offline note after revocation' });
    await repo.adjustHeroStatDelta(cloudTeam.id, player.id, 'fanny', true);
    expect(await testDb.sync_outbox.count()).toBe(beforeCount);
    expect((await testDb.teams.get(cloudTeam.id)).syncState).toBe('revoked');
  });
});

describe('flushOutbox', () => {
  it('pushes in dependency order and marks matching local rows synced', async () => {
    const team = await repo.createTeam({ name: 'Echo' });
    await repo.updateTeam(team.id, { shareMode: 'cloud_private' });
    const player = await repo.savePlayer({ teamId: team.id, ign: 'KarlTzy', lane: 'Jungle' });
    await repo.upsertHeroStat({
      teamId: team.id,
      playerId: player.id,
      heroId: 'fanny',
      manualGames: 4,
      manualWins: 3,
    });
    const { match, picks } = await repo.saveMatchWithPicks(
      { teamId: team.id, result: 'win', side: 'blue' },
      [{ playerId: player.id, heroId: 'ling' }],
    );

    const mockSupabase = createMockSupabase();
    const engine = createSyncEngine({ scoutDb: testDb, supabase: mockSupabase });
    const result = await engine.flushOutbox();

    expect(result).toEqual({ pushed: 5, failed: 0, skipped: 0 });
    expect(mockSupabase.calls.upserts.map((c) => c.table)).toEqual([
      'teams',
      'players',
      'matches',
      'hero_stats',
      'match_picks',
    ]);
    expect(await testDb.sync_outbox.count()).toBe(0);
    expect((await testDb.teams.get(team.id)).syncState).toBe('synced');
    expect((await testDb.players.get(player.id)).syncState).toBe('synced');
    expect((await testDb.matches.get(match.id)).syncState).toBe('synced');
    expect((await testDb.match_picks.get(picks[0].id)).syncState).toBe('synced');
  });

  it('records exponential backoff on transient failures and skips entries until nextRetryAt', async () => {
    const team = await repo.createTeam({ name: 'Falcons' });
    await repo.updateTeam(team.id, { shareMode: 'cloud_private' });

    const mockSupabase = createMockSupabase({
      upsertImpl: () => ({ error: new Error('network timeout') }),
    });
    const engine = createSyncEngine({ scoutDb: testDb, supabase: mockSupabase });

    const first = await engine.flushOutbox();
    expect(first).toEqual({ pushed: 0, failed: 1, skipped: 0 });

    const [entry] = await testDb.sync_outbox.toArray();
    expect(entry.retryCount).toBe(1);
    expect(entry.lastError).toBe('network timeout');
    expect(Date.parse(entry.nextRetryAt)).toBeGreaterThan(Date.now());

    // Immediate retry should skip due to backoff
    const second = await engine.flushOutbox();
    expect(second).toEqual({ pushed: 0, failed: 0, skipped: 1 });
    expect(mockSupabase.calls.upserts).toHaveLength(1);
  });
});

describe('pullTeamDelta', () => {
  it('pulls only updated_at > cursor, enforces LWW with local pending tie-breaker, and advances cursor', async () => {
    const teamId = createId();
    const olderTs = '2026-12-22T10:00:00.000Z';
    const cursorTs = '2026-12-22T11:00:00.000Z';
    const newerTs = '2026-12-22T12:00:00.000Z';

    await testDb.teams.put({
      id: teamId,
      name: 'Local Team',
      tag: 'LOC',
      region: 'PH',
      notes: 'local notes',
      ownerId: 'u1',
      shareMode: 'link_editor',
      shareToken: 'tok',
      shareTokenVersion: 1,
      createdAt: olderTs,
      updatedAt: cursorTs,
      deletedAt: null,
      syncState: 'synced',
    });
    await testDb.players.bulkPut([
      {
        id: 'p-older-remote',
        teamId,
        ign: 'KeepLocalNewer',
        lane: 'EXP',
        totalGamesOverride: null,
        notes: '',
        sortOrder: 0,
        createdAt: olderTs,
        updatedAt: newerTs,
        deletedAt: null,
        syncState: 'synced',
      },
      {
        id: 'p-tie-pending',
        teamId,
        ign: 'KeepPendingTie',
        lane: 'Mid',
        totalGamesOverride: null,
        notes: '',
        sortOrder: 2,
        createdAt: olderTs,
        updatedAt: newerTs,
        deletedAt: null,
        syncState: 'pending',
      },
      {
        id: 'p-remote-wins',
        teamId,
        ign: 'OldSynced',
        lane: 'Gold',
        totalGamesOverride: null,
        notes: '',
        sortOrder: 3,
        createdAt: olderTs,
        updatedAt: cursorTs,
        deletedAt: null,
        syncState: 'synced',
      },
    ]);
    await testDb.sync_cursors.put({ teamId, lastPulledAt: cursorTs });

    const mockSupabase = createMockSupabase({
      selectImpl(table) {
        if (table === 'players') {
          return {
            error: null,
            data: [
              {
                id: 'p-older-remote',
                team_id: teamId,
                ign: 'StaleRemote',
                lane: 'EXP',
                total_games_override: null,
                notes: '',
                sort_order: 0,
                created_at: olderTs,
                updated_at: cursorTs,
                deleted_at: null,
              },
              {
                id: 'p-tie-pending',
                team_id: teamId,
                ign: 'RemoteTie',
                lane: 'Mid',
                total_games_override: null,
                notes: '',
                sort_order: 2,
                created_at: olderTs,
                updated_at: newerTs,
                deleted_at: null,
              },
              {
                id: 'p-remote-wins',
                team_id: teamId,
                ign: 'RemoteWinner',
                lane: 'Gold',
                total_games_override: null,
                notes: '',
                sort_order: 3,
                created_at: olderTs,
                updated_at: newerTs,
                deleted_at: null,
              },
              {
                id: 'p-new-remote',
                team_id: teamId,
                ign: 'BrandNew',
                lane: 'Roam',
                total_games_override: null,
                notes: '',
                sort_order: 4,
                created_at: newerTs,
                updated_at: newerTs,
                deleted_at: null,
              },
            ],
          };
        }
        return { data: [], error: null };
      },
    });

    const engine = createSyncEngine({ scoutDb: testDb, supabase: mockSupabase });
    const res = await engine.pullTeamDelta(teamId);

    expect(res.revoked).toBe(false);
    expect(res.pulled).toBe(2);
    expect(res.cursor).toBe(newerTs);
    expect(mockSupabase.calls.selects.every((s) => s.filters['gt:updated_at'] === cursorTs)).toBe(
      true,
    );
    expect((await testDb.players.get('p-older-remote')).ign).toBe('KeepLocalNewer');
    expect((await testDb.players.get('p-tie-pending')).ign).toBe('KeepPendingTie');
    expect((await testDb.players.get('p-remote-wins')).ign).toBe('RemoteWinner');
    expect((await testDb.players.get('p-new-remote')).ign).toBe('BrandNew');
    expect((await testDb.sync_cursors.get(teamId)).lastPulledAt).toBe(newerTs);
  });
});

describe('handleRevocation & promoteTeamToCloud', () => {
  it('revokes team on 403/RLS error, clears outbox, and forks pending edits into a private local backup with remapped UUIDs', async () => {
    const team = await repo.createTeam({ name: 'Team Liquid' });
    await repo.updateTeam(team.id, { shareMode: 'link_editor', ownerId: 'owner-1', shareToken: 't1' });
    const player = await repo.savePlayer({ teamId: team.id, ign: 'KarlTzy', lane: 'Jungle' });
    await repo.upsertHeroStat({
      teamId: team.id,
      playerId: player.id,
      heroId: 'ling',
      manualGames: 5,
      manualWins: 4,
    });
    const { match, picks } = await repo.saveMatchWithPicks(
      { teamId: team.id, result: 'win', side: 'blue' },
      [{ playerId: player.id, heroId: 'ling' }],
    );

    const onRevoked = vi.fn();
    const mockSupabase = createMockSupabase({
      upsertImpl: () => ({ error: { status: 403, code: '42501', message: 'permission denied' } }),
    });
    const engine = createSyncEngine({ scoutDb: testDb, supabase: mockSupabase, onRevoked });

    await engine.flushOutbox();

    expect((await testDb.teams.get(team.id)).syncState).toBe('revoked');
    expect(await testDb.sync_outbox.where('teamId').equals(team.id).count()).toBe(0);
    expect(onRevoked).toHaveBeenCalledTimes(1);

    const { backupTeamId } = onRevoked.mock.calls[0][0];
    expect(backupTeamId).toBeTruthy();
    expect(backupTeamId).not.toBe(team.id);

    const backupTeam = await testDb.teams.get(backupTeamId);
    expect(backupTeam.name).toBe('Team Liquid (Local Backup)');
    expect(backupTeam.shareMode).toBe('private');
    expect(backupTeam.ownerId).toBeNull();
    expect(backupTeam.shareToken).toBeNull();
    expect(backupTeam.syncState).toBe('local');

    const [backupPlayer] = await testDb.players.where('teamId').equals(backupTeamId).toArray();
    const [backupStat] = await testDb.hero_stats.where('teamId').equals(backupTeamId).toArray();
    const [backupMatch] = await testDb.matches.where('teamId').equals(backupTeamId).toArray();
    const [backupPick] = await testDb.match_picks.where('teamId').equals(backupTeamId).toArray();

    expect(backupPlayer.id).not.toBe(player.id);
    expect(backupMatch.id).not.toBe(match.id);
    expect(backupPick.id).not.toBe(picks[0].id);
    expect(backupStat.playerId).toBe(backupPlayer.id);
    expect(backupPick.playerId).toBe(backupPlayer.id);
    expect(backupPick.matchId).toBe(backupMatch.id);
    expect(backupPlayer.syncState).toBe('local');
    expect(backupStat.syncState).toBe('local');
    expect(backupMatch.syncState).toBe('local');
    expect(backupPick.syncState).toBe('local');
  });

  it('promotes a private team and all children (including tombstones) atomically into sync_outbox', async () => {
    const team = await repo.createTeam({ name: 'RRQ Hoshi' });
    const player = await repo.savePlayer({ teamId: team.id, ign: 'Skylar', lane: 'Gold' });
    const activeStat = await repo.upsertHeroStat({
      teamId: team.id,
      playerId: player.id,
      heroId: 'beatrix',
      manualGames: 6,
      manualWins: 5,
    });
    const deletedStat = await repo.upsertHeroStat({
      teamId: team.id,
      playerId: player.id,
      heroId: 'claude',
      manualGames: 2,
      manualWins: 1,
    });
    await repo.softDeleteHeroStat(deletedStat.id);
    await repo.saveMatchWithPicks(
      { teamId: team.id, result: 'win', side: 'red' },
      [{ playerId: player.id, heroId: 'beatrix' }],
    );

    expect(await testDb.sync_outbox.count()).toBe(0);

    const engine = createSyncEngine({ scoutDb: testDb, supabase: createMockSupabase() });
    const promoted = await engine.promoteTeamToCloud(team.id, 'owner-99', 'cloud_private');

    expect(promoted.ownerId).toBe('owner-99');
    expect(promoted.shareMode).toBe('cloud_private');
    expect(promoted.syncState).toBe('pending');

    const outbox = await testDb.sync_outbox.toArray();
    expect(outbox).toHaveLength(6); // team + player + 2 stats (incl tombstone) + match + pick

    const delEntry = outbox.find((e) => e.entityId === deletedStat.id);
    expect(delEntry.operation).toBe('delete');
    expect(delEntry.payload.deletedAt).not.toBeNull();

    const activeEntry = outbox.find((e) => e.entityId === activeStat.id);
    expect(activeEntry.operation).toBe('upsert');
  });

  it('does not falsely revoke a newly promoted team before its initial upsert flushes', async () => {
    const team = await repo.createTeam({ name: 'Fresh Cloud Team' });
    await repo.savePlayer({ teamId: team.id, ign: 'Yawi', lane: 'Roam' });

    const onRevoked = vi.fn();
    const mockSupabase = createMockSupabase({
      selectImpl: () => ({ data: [], error: null }),
    });
    const engine = createSyncEngine({ scoutDb: testDb, supabase: mockSupabase, onRevoked });

    await engine.promoteTeamToCloud(team.id, 'owner-1', 'cloud_private');
    const res = await engine.pullTeamDelta(team.id);

    expect(res).toEqual({ pulled: 0, cursor: null, revoked: false });
    expect(onRevoked).not.toHaveBeenCalled();
    expect((await testDb.teams.get(team.id)).syncState).toBe('pending');
    expect(await testDb.sync_outbox.where('teamId').equals(team.id).count()).toBe(2);
  });

  it('persists server-assigned updated_at after flush so fast client clocks do not drop newer remote edits', async () => {
    const team = await repo.createTeam({ name: 'Clock Test' });
    await repo.updateTeam(team.id, { shareMode: 'cloud_private' });
    const player = await repo.savePlayer({ teamId: team.id, ign: 'FastClock', lane: 'Mid' });

    // Simulate a client clock 1 hour ahead of the server
    const fastClientTs = '2026-12-22T15:00:00.000Z';
    const serverTs = '2026-12-22T14:00:00.000Z';
    const newerRemoteTs = '2026-12-22T14:05:00.000Z';

    await testDb.players.put({ ...player, updatedAt: fastClientTs, syncState: 'pending' });
    const [playerOutbox] = await testDb.sync_outbox.where('entityId').equals(player.id).toArray();
    await testDb.sync_outbox.put({
      ...playerOutbox,
      payload: { ...playerOutbox.payload, updatedAt: fastClientTs },
    });

    const mockSupabase = createMockSupabase({
      upsertImpl: (table) => ({
        data: table === 'players' ? { updated_at: serverTs } : { updated_at: serverTs },
        error: null,
      }),
      selectImpl(table) {
        if (table === 'players') {
          return {
            error: null,
            data: [
              {
                id: player.id,
                team_id: team.id,
                ign: 'UpdatedOnOtherDevice',
                lane: 'Mid',
                total_games_override: null,
                notes: '',
                sort_order: 2,
                created_at: player.createdAt,
                updated_at: newerRemoteTs,
                deleted_at: null,
              },
            ],
          };
        }
        return { data: [], error: null };
      },
    });

    const engine = createSyncEngine({ scoutDb: testDb, supabase: mockSupabase });
    await engine.flushOutbox();

    const afterFlush = await testDb.players.get(player.id);
    expect(afterFlush.syncState).toBe('synced');
    expect(afterFlush.updatedAt).toBe(serverTs);

    await testDb.sync_cursors.put({ teamId: team.id, lastPulledAt: serverTs });
    const pullRes = await engine.pullTeamDelta(team.id);
    expect(pullRes.pulled).toBe(1);
    expect((await testDb.players.get(player.id)).ign).toBe('UpdatedOnOtherDevice');
  });

  it('uses partial metadata update on already-synced teams so owner/share columns are not overwritten', async () => {
    const team = await repo.createTeam({ name: 'Shared Squad', tag: 'SHD', region: 'PH' });
    await testDb.teams.put({
      ...team,
      ownerId: 'owner-1',
      shareMode: 'link_editor',
      shareToken: 'stale-local-token',
      shareTokenVersion: 1,
      syncState: 'synced',
    });
    await testDb.sync_cursors.put({ teamId: team.id, lastPulledAt: '2026-12-22T12:00:00.000Z' });

    await repo.updateTeam(team.id, { notes: 'Updated scrim note' });

    const mockSupabase = createMockSupabase({
      updateImpl: () => ({ data: { updated_at: '2026-12-22T12:05:00.000Z' }, error: null }),
    });
    const engine = createSyncEngine({ scoutDb: testDb, supabase: mockSupabase });
    const res = await engine.flushOutbox();

    expect(res).toEqual({ pushed: 1, failed: 0, skipped: 0 });
    expect(mockSupabase.calls.upserts).toHaveLength(0);
    expect(mockSupabase.calls.updates).toHaveLength(1);
    expect(mockSupabase.calls.updates[0].table).toBe('teams');
    expect(mockSupabase.calls.updates[0].filters).toEqual({ 'eq:id': team.id });
    expect(mockSupabase.calls.updates[0].patch).toEqual({
      name: 'Shared Squad',
      tag: 'SHD',
      region: 'PH',
      notes: 'Updated scrim note',
    });
    expect(mockSupabase.calls.updates[0].patch).not.toHaveProperty('share_token');
    expect(mockSupabase.calls.updates[0].patch).not.toHaveProperty('share_mode');
    expect(mockSupabase.calls.updates[0].patch).not.toHaveProperty('owner_id');
  });
});
