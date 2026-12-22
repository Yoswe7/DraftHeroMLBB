import { db } from '../db/schema.js';
import { createId, nowIso } from '../domain/types.js';
import { REMOTE_SELECT_COLUMNS, fromRemoteRow, toRemoteRow } from './mappers.js';
import { getSupabaseClient } from './supabaseClient.js';

const PUSH_ORDER = ['teams', 'players', 'matches', 'hero_stats', 'match_picks'];
const CHILD_TABLES = ['players', 'matches', 'hero_stats', 'match_picks'];
const ORDER_INDEX = Object.fromEntries(PUSH_ORDER.map((table, index) => [table, index]));

const REALTIME_DEBOUNCE_MS = 400;
const REVOCATION_MESSAGE_RE = /SIGN_IN_REQUIRED|revoked/i;

/**
 * Detects auth/RLS revocation errors returned by Supabase/PostgREST.
 * @param {unknown} err
 * @returns {boolean}
 */
export function isRevocationError(err) {
  if (!err || typeof err !== 'object') return false;
  const record = /** @type {Record<string, any>} */ (err);
  const status = Number(record.status ?? record.statusCode);
  if (status === 401 || status === 403) return true;
  const code = String(record.code ?? '');
  if (code === '42501' || code === 'PGRST301' || code === '401' || code === '403') return true;
  const message = String(record.message ?? record.error_description ?? record.details ?? '');
  return REVOCATION_MESSAGE_RE.test(message);
}

/**
 * Exponential retry backoff in milliseconds, capped at 60s.
 * @param {number} retryCount
 * @returns {number}
 */
export function computeBackoffMs(retryCount) {
  const step = Math.min(Math.max(0, Number(retryCount) || 0), 6);
  return Math.min(60_000, 1000 * 2 ** step);
}

/**
 * Enqueue or coalesce an outbox entry for `(entityType, entityId)`.
 * Safe to invoke inside an existing Dexie rw transaction covering `sync_outbox`.
 */
export async function enqueueOutboxEntry(scoutDb, entityType, entityId, teamId, operation, payload) {
  const matches = await scoutDb.sync_outbox.where('entityId').equals(entityId).toArray();
  const same = matches.filter((entry) => entry.entityType === entityType);
  const createdAt = nowIso();
  const { syncState: _ignored, ...cleanPayload } = payload ?? {};

  if (same.length > 0) {
    const [keep, ...dupes] = same;
    if (dupes.length > 0) {
      await scoutDb.sync_outbox.bulkDelete(dupes.map((entry) => entry.id));
    }
    const updated = {
      ...keep,
      teamId,
      operation,
      payload: cleanPayload,
      createdAt,
      retryCount: 0,
      lastError: null,
      nextRetryAt: null,
    };
    await scoutDb.sync_outbox.put(updated);
    return updated;
  }

  const entry = {
    id: createId(),
    entityType,
    entityId,
    teamId,
    operation,
    payload: cleanPayload,
    createdAt,
    retryCount: 0,
    lastError: null,
    nextRetryAt: null,
  };
  await scoutDb.sync_outbox.put(entry);
  return entry;
}

/**
 * Create a sync engine bound to a Dexie instance and optional Supabase client.
 */
export function createSyncEngine({
  scoutDb = db,
  supabase = getSupabaseClient(),
  onStatusChange,
  onRevoked,
} = {}) {
  let activeTeamId = null;
  let flushInFlight = null;

  function requireSupabase() {
    if (!supabase) {
      throw new Error(
        'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to enable cloud sharing.',
      );
    }
    return supabase;
  }

  async function emitStatus(state, lastError = null) {
    if (typeof onStatusChange !== 'function') return;
    const pendingCount = await scoutDb.sync_outbox.count();
    onStatusChange({ state, pendingCount, lastError });
  }

  async function handleRevocation(teamId) {
    let result = { revokedTeamId: teamId, backupTeamId: null };

    await scoutDb.transaction(
      'rw',
      scoutDb.teams,
      scoutDb.players,
      scoutDb.matches,
      scoutDb.hero_stats,
      scoutDb.match_picks,
      scoutDb.sync_outbox,
      async () => {
        const team = await scoutDb.teams.get(teamId);
        const outboxRows = await scoutDb.sync_outbox.where('teamId').equals(teamId).toArray();
        if (outboxRows.length > 0) {
          await scoutDb.sync_outbox.bulkDelete(outboxRows.map((entry) => entry.id));
        }
        if (!team) return;

        const [players, matches, heroStats, matchPicks] = await Promise.all([
          scoutDb.players.where('teamId').equals(teamId).toArray(),
          scoutDb.matches.where('teamId').equals(teamId).toArray(),
          scoutDb.hero_stats.where('teamId').equals(teamId).toArray(),
          scoutDb.match_picks.where('teamId').equals(teamId).toArray(),
        ]);

        const hasPending =
          team.syncState === 'pending' ||
          players.some((row) => row.syncState === 'pending') ||
          matches.some((row) => row.syncState === 'pending') ||
          heroStats.some((row) => row.syncState === 'pending') ||
          matchPicks.some((row) => row.syncState === 'pending');

        await scoutDb.teams.put({ ...team, syncState: 'revoked' });

        if (!hasPending) return;

        const backupTeamId = createId();
        const now = nowIso();
        const playerIdMap = new Map();
        const matchIdMap = new Map();

        const backupTeam = {
          ...team,
          id: backupTeamId,
          name: `${team.name} (Local Backup)`,
          ownerId: null,
          shareMode: 'private',
          shareToken: null,
          shareTokenVersion: 0,
          updatedAt: now,
          syncState: 'local',
        };
        const backupPlayers = players.map((row) => {
          const nextId = createId();
          playerIdMap.set(row.id, nextId);
          return { ...row, id: nextId, teamId: backupTeamId, updatedAt: now, syncState: 'local' };
        });
        const backupMatches = matches.map((row) => {
          const nextId = createId();
          matchIdMap.set(row.id, nextId);
          return { ...row, id: nextId, teamId: backupTeamId, updatedAt: now, syncState: 'local' };
        });
        const backupHeroStats = heroStats.map((row) => ({
          ...row,
          id: createId(),
          teamId: backupTeamId,
          playerId: playerIdMap.get(row.playerId) ?? row.playerId,
          updatedAt: now,
          syncState: 'local',
        }));
        const backupMatchPicks = matchPicks.map((row) => ({
          ...row,
          id: createId(),
          teamId: backupTeamId,
          matchId: matchIdMap.get(row.matchId) ?? row.matchId,
          playerId: playerIdMap.get(row.playerId) ?? row.playerId,
          updatedAt: now,
          syncState: 'local',
        }));

        await scoutDb.teams.put(backupTeam);
        if (backupPlayers.length > 0) await scoutDb.players.bulkPut(backupPlayers);
        if (backupMatches.length > 0) await scoutDb.matches.bulkPut(backupMatches);
        if (backupHeroStats.length > 0) await scoutDb.hero_stats.bulkPut(backupHeroStats);
        if (backupMatchPicks.length > 0) await scoutDb.match_picks.bulkPut(backupMatchPicks);

        result = { revokedTeamId: teamId, backupTeamId };
      },
    );

    if (typeof onRevoked === 'function') {
      onRevoked(result);
    }
    return result;
  }

  async function runFlushOutbox() {
    if (!supabase) return { pushed: 0, failed: 0, skipped: 0 };

    const [entries, teams, cursors] = await Promise.all([
      scoutDb.sync_outbox.toArray(),
      scoutDb.teams.toArray(),
      scoutDb.sync_cursors.toArray(),
    ]);
    if (entries.length === 0) {
      await emitStatus('idle');
      return { pushed: 0, failed: 0, skipped: 0 };
    }

    await emitStatus('syncing');

    const revokedTeams = new Set(
      teams.filter((team) => team.syncState === 'revoked').map((team) => team.id),
    );
    const syncedTeamIds = new Set(cursors.map((cursor) => cursor.teamId));
    const ordered = [...entries].sort((a, b) => {
      const orderDiff = (ORDER_INDEX[a.entityType] ?? 99) - (ORDER_INDEX[b.entityType] ?? 99);
      if (orderDiff !== 0) return orderDiff;
      return String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? ''));
    });

    const nowMs = Date.now();
    let pushed = 0;
    let failed = 0;
    let skipped = 0;
    let lastError = null;

    for (const entry of ordered) {
      if (revokedTeams.has(entry.teamId)) {
        skipped += 1;
        continue;
      }
      if (entry.nextRetryAt && Date.parse(entry.nextRetryAt) > nowMs) {
        skipped += 1;
        continue;
      }

      const remoteRow = toRemoteRow(entry.entityType, entry.payload);
      // Avoid overwriting owner/share columns on routine edits to already-synced teams.
      const isPartialTeamUpdate =
        entry.entityType === 'teams' &&
        entry.operation === 'upsert' &&
        syncedTeamIds.has(entry.teamId);

      let serverUpdatedAt = null;
      let error = null;
      try {
        const writeQuery = isPartialTeamUpdate
          ? supabase
              .from('teams')
              .update({
                name: remoteRow.name,
                tag: remoteRow.tag,
                region: remoteRow.region,
                notes: remoteRow.notes,
              })
              .eq('id', entry.entityId)
          : supabase.from(entry.entityType).upsert(remoteRow, { onConflict: 'id' });
        const response = await writeQuery.select('updated_at').maybeSingle();
        error = response?.error ?? null;
        serverUpdatedAt = response?.data?.updated_at ?? null;
      } catch (thrown) {
        error = thrown;
      }

      if (error) {
        failed += 1;
        lastError = error.message ?? String(error);
        if (isRevocationError(error)) {
          revokedTeams.add(entry.teamId);
          await handleRevocation(entry.teamId);
          continue;
        }
        const retryCount = (entry.retryCount ?? 0) + 1;
        const nextRetryAt = new Date(Date.now() + computeBackoffMs(retryCount)).toISOString();
        await scoutDb.sync_outbox.put({
          ...entry,
          retryCount,
          lastError,
          nextRetryAt,
        });
        continue;
      }

      await scoutDb.transaction(
        'rw',
        scoutDb.sync_outbox,
        scoutDb.table(entry.entityType),
        async () => {
          const currentEntry = await scoutDb.sync_outbox.get(entry.id);
          // Leave newer coalesced edits in the outbox if mutated while this push was in flight.
          if (currentEntry && currentEntry.createdAt === entry.createdAt) {
            await scoutDb.sync_outbox.delete(entry.id);
          }
          const localRow = await scoutDb.table(entry.entityType).get(entry.entityId);
          if (
            localRow &&
            localRow.syncState === 'pending' &&
            localRow.updatedAt === entry.payload?.updatedAt
          ) {
            await scoutDb.table(entry.entityType).put({
              ...localRow,
              updatedAt: serverUpdatedAt ?? localRow.updatedAt,
              syncState: 'synced',
            });
          }
        },
      );
      pushed += 1;
    }

    await emitStatus(failed > 0 ? 'error' : 'idle', lastError);
    return { pushed, failed, skipped };
  }

  function flushOutbox() {
    if (flushInFlight) return flushInFlight;
    flushInFlight = runFlushOutbox().finally(() => {
      flushInFlight = null;
    });
    return flushInFlight;
  }

  async function pullTeamDelta(teamId) {
    if (!supabase || !teamId) return { pulled: 0, cursor: null, revoked: false };

    const localTeam = await scoutDb.teams.get(teamId);
    if (localTeam?.syncState === 'revoked') {
      return { pulled: 0, cursor: null, revoked: true };
    }

    const cursorRow = await scoutDb.sync_cursors.get(teamId);
    const cursor = cursorRow?.lastPulledAt ?? null;
    const fetched = [];

    const tablesToPull = ['teams', ...CHILD_TABLES];
    for (const tableName of tablesToPull) {
      let query = supabase
        .from(tableName)
        .select(REMOTE_SELECT_COLUMNS[tableName])
        .eq(tableName === 'teams' ? 'id' : 'team_id', teamId);
      if (cursor) {
        query = query.gt('updated_at', cursor);
      }

      const { data, error } = await query;
      if (error) {
        if (isRevocationError(error)) {
          await handleRevocation(teamId);
          return { pulled: 0, cursor, revoked: true };
        }
        await emitStatus('error', error.message ?? String(error));
        throw error;
      }

      const rows = Array.isArray(data) ? data : data ? [data] : [];
      if (tableName === 'teams' && !cursor && rows.length === 0) {
        const pendingEntries = await scoutDb.sync_outbox.where('teamId').equals(teamId).toArray();
        const hasPendingTeamUpsert = pendingEntries.some(
          (entry) =>
            entry.entityType === 'teams' &&
            entry.entityId === teamId &&
            entry.operation === 'upsert',
        );
        if (hasPendingTeamUpsert) {
          return { pulled: 0, cursor, revoked: false };
        }
        await handleRevocation(teamId);
        return { pulled: 0, cursor, revoked: true };
      }
      fetched.push({ tableName, rows });
    }

    let maxUpdatedAt = cursor;
    let maxMs = cursor ? Date.parse(cursor) : -Infinity;
    let pulled = 0;

    await scoutDb.transaction(
      'rw',
      scoutDb.teams,
      scoutDb.players,
      scoutDb.matches,
      scoutDb.hero_stats,
      scoutDb.match_picks,
      scoutDb.sync_cursors,
      async () => {
        for (const { tableName, rows } of fetched) {
          const table = scoutDb.table(tableName);
          for (const remoteRow of rows) {
            const remoteUpdatedAt = remoteRow.updated_at;
            const remoteMsRaw = Date.parse(remoteUpdatedAt);
            if (Number.isFinite(remoteMsRaw) && remoteMsRaw > maxMs) {
              maxMs = remoteMsRaw;
              maxUpdatedAt = remoteUpdatedAt;
            }

            const incoming = fromRemoteRow(tableName, remoteRow, 'synced');
            const existing = await table.get(incoming.id);
            if (!existing) {
              await table.put(incoming);
              pulled += 1;
              continue;
            }

            const remoteMs = Date.parse(incoming.updatedAt);
            const localMs = Date.parse(existing.updatedAt);
            // Keep unsynced local edits on ties or when local is newer.
            if (
              existing.syncState === 'pending' &&
              Number.isFinite(localMs) &&
              (!Number.isFinite(remoteMs) || remoteMs <= localMs)
            ) {
              continue;
            }
            if (
              !Number.isFinite(localMs) ||
              (Number.isFinite(remoteMs) && remoteMs >= localMs)
            ) {
              await table.put(incoming);
              pulled += 1;
            }
          }
        }

        if (maxUpdatedAt && maxUpdatedAt !== cursor) {
          await scoutDb.sync_cursors.put({ teamId, lastPulledAt: maxUpdatedAt });
        }
      },
    );

    await emitStatus('idle');
    return { pulled, cursor: maxUpdatedAt, revoked: false };
  }

  async function promoteTeamToCloud(teamId, ownerId, shareMode = 'cloud_private') {
    return scoutDb.transaction(
      'rw',
      scoutDb.teams,
      scoutDb.players,
      scoutDb.matches,
      scoutDb.hero_stats,
      scoutDb.match_picks,
      scoutDb.sync_outbox,
      async () => {
        const team = await scoutDb.teams.get(teamId);
        if (!team) throw new Error(`Team "${teamId}" not found.`);
        const now = nowIso();
        const updatedTeam = {
          ...team,
          ownerId: ownerId ?? team.ownerId ?? null,
          shareMode,
          updatedAt: now,
          syncState: 'pending',
        };
        await scoutDb.teams.put(updatedTeam);
        await enqueueOutboxEntry(
          scoutDb,
          'teams',
          updatedTeam.id,
          updatedTeam.id,
          updatedTeam.deletedAt ? 'delete' : 'upsert',
          updatedTeam,
        );

        for (const tableName of CHILD_TABLES) {
          const table = scoutDb.table(tableName);
          const rows = await table.where('teamId').equals(teamId).toArray();
          if (rows.length === 0) continue;
          const promoted = rows.map((row) => ({ ...row, syncState: 'pending' }));
          await table.bulkPut(promoted);
          for (const row of promoted) {
            await enqueueOutboxEntry(
              scoutDb,
              tableName,
              row.id,
              teamId,
              row.deletedAt ? 'delete' : 'upsert',
              row,
            );
          }
        }

        return updatedTeam;
      },
    );
  }

  function subscribeToTeam(teamId) {
    activeTeamId = teamId || null;
    if (!supabase || !teamId) return () => {};

    let timer = null;
    const schedulePull = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        pullTeamDelta(teamId).catch(() => {});
      }, REALTIME_DEBOUNCE_MS);
    };

    const channel = supabase.channel(`team-sync:${teamId}`);
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'teams', filter: `id=eq.${teamId}` },
      schedulePull,
    );
    for (const tableName of CHILD_TABLES) {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table: tableName, filter: `team_id=eq.${teamId}` },
        schedulePull,
      );
    }
    channel.subscribe();

    return () => {
      if (timer) clearTimeout(timer);
      if (activeTeamId === teamId) activeTeamId = null;
      supabase.removeChannel(channel);
    };
  }

  function startAutoSync() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return () => {};

    const syncNow = () => {
      if (!supabase) return;
      flushOutbox().catch(() => {});
      if (activeTeamId) {
        pullTeamDelta(activeTeamId).catch(() => {});
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncNow();
      }
    };

    window.addEventListener('online', syncNow);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('online', syncNow);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }

  async function joinTeamByShareToken(token) {
    const client = requireSupabase();
    const { data, error } = await client.rpc('join_team_by_share_token', { p_token: token });
    if (error) throw error;
    return data;
  }

  async function claimPendingInvites() {
    const client = requireSupabase();
    const { data, error } = await client.rpc('claim_pending_invites');
    if (error) throw error;
    return data;
  }

  async function rotateTeamShareToken(teamId, shareMode, regenerate = false) {
    const client = requireSupabase();
    const { data, error } = await client.rpc('rotate_team_share_token', {
      p_team_id: teamId,
      p_share_mode: shareMode,
      p_regenerate: regenerate,
    });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    if (row) {
      const localTeam = await scoutDb.teams.get(teamId);
      if (localTeam) {
        const mapped = fromRemoteRow('teams', row, 'synced');
        await scoutDb.teams.put({
          ...localTeam,
          shareMode: mapped.shareMode ?? shareMode,
          shareToken: mapped.shareToken !== undefined ? mapped.shareToken : localTeam.shareToken,
          shareTokenVersion: mapped.shareTokenVersion ?? localTeam.shareTokenVersion,
          updatedAt: mapped.updatedAt ?? localTeam.updatedAt,
          syncState: localTeam.syncState === 'pending' ? 'pending' : 'synced',
        });
      }
    }
    return row;
  }

  async function getTeamMembership(teamId) {
    const client = requireSupabase();
    const { data, error } = await client.rpc('get_team_membership', { p_team_id: teamId });
    if (error) throw error;
    return Array.isArray(data) ? data[0] ?? null : data;
  }

  async function listTeamAccess(teamId) {
    const client = requireSupabase();
    const [membersRes, invitesRes] = await Promise.all([
      client
        .from('team_members')
        .select(REMOTE_SELECT_COLUMNS.team_members)
        .eq('team_id', teamId),
      client
        .from('team_invites')
        .select(REMOTE_SELECT_COLUMNS.team_invites)
        .eq('team_id', teamId),
    ]);
    if (membersRes.error) throw membersRes.error;
    if (invitesRes.error) throw invitesRes.error;
    return {
      members: (membersRes.data ?? []).map((row) => fromRemoteRow('team_members', row)),
      invites: (invitesRes.data ?? []).map((row) => fromRemoteRow('team_invites', row)),
    };
  }

  async function inviteMemberByEmail(teamId, email, role) {
    const client = requireSupabase();
    const cleanEmail = String(email ?? '').trim().toLowerCase();
    if (!cleanEmail) throw new Error('Email is required.');
    const { data: userData } = await client.auth.getUser();
    const invitedBy = userData?.user?.id ?? null;

    // Lookup + update/insert avoids ON CONFLICT failing against the (team_id, lower(email)) expression index.
    const { data: existing, error: lookupError } = await client
      .from('team_invites')
      .select('id')
      .eq('team_id', teamId)
      .eq('email', cleanEmail)
      .maybeSingle();
    if (lookupError) throw lookupError;

    const mutation = existing
      ? client
          .from('team_invites')
          .update({ role, invited_by: invitedBy })
          .eq('id', existing.id)
      : client.from('team_invites').insert({
          team_id: teamId,
          email: cleanEmail,
          role,
          invited_by: invitedBy,
        });

    const { data, error } = await mutation.select(REMOTE_SELECT_COLUMNS.team_invites).single();
    if (error) throw error;
    return fromRemoteRow('team_invites', data);
  }

  async function updateMemberRole(teamId, userId, role) {
    const client = requireSupabase();
    const { data, error } = await client
      .from('team_members')
      .update({ role })
      .eq('team_id', teamId)
      .eq('user_id', userId)
      .select(REMOTE_SELECT_COLUMNS.team_members)
      .single();
    if (error) throw error;
    return fromRemoteRow('team_members', data);
  }

  async function removeMember(teamId, userId) {
    const client = requireSupabase();
    const { error } = await client
      .from('team_members')
      .delete()
      .eq('team_id', teamId)
      .eq('user_id', userId);
    if (error) throw error;
  }

  async function cancelInvite(inviteId) {
    const client = requireSupabase();
    const { error } = await client.from('team_invites').delete().eq('id', inviteId);
    if (error) throw error;
  }

  return {
    flushOutbox,
    pullTeamDelta,
    handleRevocation,
    promoteTeamToCloud,
    subscribeToTeam,
    startAutoSync,
    joinTeamByShareToken,
    claimPendingInvites,
    rotateTeamShareToken,
    getTeamMembership,
    listTeamAccess,
    inviteMemberByEmail,
    updateMemberRole,
    removeMember,
    cancelInvite,
  };
}

export const syncEngine = createSyncEngine();
