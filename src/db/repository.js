import { buildBackupPayload, validateBackupPayload } from '../domain/backup.js';
import { deriveDraftSets } from '../domain/draftPredictor.js';
import { LANES, clampNonNegativeInt, createId, nowIso } from '../domain/types.js';
import { enqueueOutboxEntry } from '../sync/syncEngine.js';
import { db } from './schema.js';

const SYNCED_TABLES = ['teams', 'players', 'hero_stats', 'matches', 'match_picks'];
const VALID_SIDES = new Set(['blue', 'red', 'unknown']);
const VALID_RESULTS = new Set(['win', 'loss']);

export function shouldQueueSync(team) {
  return Boolean(team && team.shareMode !== 'private' && team.syncState !== 'revoked');
}

function isActive(record) {
  return record != null && record.deletedAt == null;
}

function stampForWrite(existing, team) {
  const now = nowIso();
  let syncState = 'local';
  if (shouldQueueSync(team)) {
    syncState = 'pending';
  } else if (existing?.syncState === 'revoked') {
    syncState = 'revoked';
  }
  return {
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    syncState,
  };
}

function sanitizeManualCounts(manualGames, manualWins) {
  const games = clampNonNegativeInt(manualGames);
  const wins = Math.min(clampNonNegativeInt(manualWins), games);
  return { manualGames: games, manualWins: wins };
}

function normalizeOptionalInt(value) {
  if (value == null || value === '') return null;
  if (!Number.isFinite(Number(value))) return null;
  return clampNonNegativeInt(value);
}

function normalizeHeroIdList(ids) {
  if (!Array.isArray(ids)) return [];
  const seen = new Set();
  const out = [];
  for (const id of ids) {
    if (typeof id !== 'string') continue;
    const trimmed = id.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

async function findHeroStatForPair(table, playerId, heroId) {
  const matches = await table.where('[playerId+heroId]').equals([playerId, heroId]).toArray();
  if (matches.length === 0) return null;
  const active = matches.find(isActive);
  if (active) return active;
  return matches.sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0))[0];
}

async function tombstoneRows(table, rows, deletedAt, team, scoutDb) {
  const toUpdate = [];
  for (const row of rows) {
    if (!isActive(row)) continue;
    const stamp = stampForWrite(row, team);
    toUpdate.push({
      ...row,
      deletedAt,
      updatedAt: stamp.updatedAt,
      syncState: stamp.syncState,
    });
  }
  if (toUpdate.length > 0) {
    await table.bulkPut(toUpdate);
    if (scoutDb && shouldQueueSync(team)) {
      for (const row of toUpdate) {
        await enqueueOutboxEntry(scoutDb, table.name, row.id, team.id, 'delete', row);
      }
    }
  }
}

/**
 * Create a repository bound to a Dexie scout database instance.
 * @param {ReturnType<typeof import('./schema.js').createScoutDb>} [scoutDb=db]
 */
export function createRepository(scoutDb = db) {
  async function toggleDraftBucket(teamId, heroId, targetKey) {
    const cleanHeroId = String(heroId ?? '').trim();
    if (!teamId || !cleanHeroId) {
      throw new Error('teamId and heroId are required to toggle draft state.');
    }
    return scoutDb.transaction('rw', scoutDb.draft_state, async () => {
      const existing = (await scoutDb.draft_state.get(teamId)) ?? {
        teamId,
        bannedHeroIds: [],
        ourPickedHeroIds: [],
        enemyPickedHeroIds: [],
        updatedAt: nowIso(),
      };
      const wasInTarget = (existing[targetKey] ?? []).includes(cleanHeroId);
      const next = {
        teamId,
        bannedHeroIds: (existing.bannedHeroIds ?? []).filter((id) => id !== cleanHeroId),
        ourPickedHeroIds: (existing.ourPickedHeroIds ?? []).filter((id) => id !== cleanHeroId),
        enemyPickedHeroIds: (existing.enemyPickedHeroIds ?? []).filter((id) => id !== cleanHeroId),
        updatedAt: nowIso(),
      };
      if (!wasInTarget) {
        next[targetKey].push(cleanHeroId);
      }
      await scoutDb.draft_state.put(next);
      return next;
    });
  }

  return {
    async createTeam({ name, tag = '', region = '', notes = '' }) {
      const cleanName = String(name ?? '').trim();
      if (!cleanName) throw new Error('Team name is required.');
      const stamp = stampForWrite(null, null);
      const team = {
        id: createId(),
        name: cleanName,
        tag: String(tag ?? '').trim(),
        region: String(region ?? '').trim(),
        notes: String(notes ?? ''),
        ownerId: null,
        shareMode: 'private',
        shareToken: null,
        shareTokenVersion: 0,
        createdAt: stamp.createdAt,
        updatedAt: stamp.updatedAt,
        deletedAt: null,
        syncState: stamp.syncState,
      };
      await scoutDb.teams.put(team);
      return team;
    },

    async updateTeam(teamId, patch = {}) {
      return scoutDb.transaction('rw', scoutDb.teams, scoutDb.sync_outbox, async () => {
        const existing = await scoutDb.teams.get(teamId);
        if (!existing) throw new Error(`Team "${teamId}" not found.`);
        const nextName = patch.name !== undefined ? String(patch.name).trim() : existing.name;
        if (!nextName) throw new Error('Team name is required.');
        const merged = {
          ...existing,
          ...patch,
          id: existing.id,
          name: nextName,
          tag: patch.tag !== undefined ? String(patch.tag).trim() : existing.tag,
          region: patch.region !== undefined ? String(patch.region).trim() : existing.region,
          notes: patch.notes !== undefined ? String(patch.notes) : existing.notes,
          createdAt: existing.createdAt,
        };
        const stamp = stampForWrite(existing, merged);
        const record = {
          ...merged,
          updatedAt: stamp.updatedAt,
          syncState: stamp.syncState,
        };
        await scoutDb.teams.put(record);
        if (shouldQueueSync(record)) {
          await enqueueOutboxEntry(scoutDb, 'teams', record.id, record.id, 'upsert', record);
        }
        return record;
      });
    },

    async softDeleteTeam(teamId) {
      return scoutDb.transaction(
        'rw',
        scoutDb.teams,
        scoutDb.players,
        scoutDb.hero_stats,
        scoutDb.matches,
        scoutDb.match_picks,
        scoutDb.draft_state,
        scoutDb.sync_outbox,
        async () => {
          const team = await scoutDb.teams.get(teamId);
          if (!team) return null;
          const deletedAt = nowIso();
          const stamp = stampForWrite(team, team);
          const updatedTeam = {
            ...team,
            deletedAt,
            updatedAt: stamp.updatedAt,
            syncState: stamp.syncState,
          };
          await scoutDb.teams.put(updatedTeam);
          if (shouldQueueSync(team)) {
            await enqueueOutboxEntry(
              scoutDb,
              'teams',
              updatedTeam.id,
              updatedTeam.id,
              'delete',
              updatedTeam,
            );
          }

          const [players, heroStats, matches, matchPicks] = await Promise.all([
            scoutDb.players.where('teamId').equals(teamId).toArray(),
            scoutDb.hero_stats.where('teamId').equals(teamId).toArray(),
            scoutDb.matches.where('teamId').equals(teamId).toArray(),
            scoutDb.match_picks.where('teamId').equals(teamId).toArray(),
          ]);

          await Promise.all([
            tombstoneRows(scoutDb.players, players, deletedAt, team, scoutDb),
            tombstoneRows(scoutDb.hero_stats, heroStats, deletedAt, team, scoutDb),
            tombstoneRows(scoutDb.matches, matches, deletedAt, team, scoutDb),
            tombstoneRows(scoutDb.match_picks, matchPicks, deletedAt, team, scoutDb),
            scoutDb.draft_state.delete(teamId),
          ]);

          return updatedTeam;
        },
      );
    },

    async savePlayer(input) {
      const { id, teamId, ign, lane, totalGamesOverride, notes, sortOrder } = input ?? {};
      const cleanIgn = String(ign ?? '').trim();
      if (!cleanIgn) throw new Error('Player IGN is required.');
      return scoutDb.transaction(
        'rw',
        scoutDb.teams,
        scoutDb.players,
        scoutDb.sync_outbox,
        async () => {
          const existing = id ? await scoutDb.players.get(id) : null;
          const resolvedTeamId = teamId ?? existing?.teamId;
          if (!resolvedTeamId) throw new Error('Player teamId is required.');
          const team = await scoutDb.teams.get(resolvedTeamId);
          const resolvedLane = lane ?? existing?.lane ?? 'EXP';
          const stamp = stampForWrite(existing, team);
          const record = {
            id: existing?.id ?? id ?? createId(),
            teamId: resolvedTeamId,
            ign: cleanIgn,
            lane: resolvedLane,
            totalGamesOverride:
              'totalGamesOverride' in input
                ? normalizeOptionalInt(totalGamesOverride)
                : (existing?.totalGamesOverride ?? null),
            notes: notes !== undefined ? String(notes) : (existing?.notes ?? ''),
            sortOrder:
              sortOrder !== undefined && sortOrder !== null
                ? clampNonNegativeInt(sortOrder)
                : (existing?.sortOrder ?? Math.max(0, LANES.indexOf(resolvedLane))),
            createdAt: stamp.createdAt,
            updatedAt: stamp.updatedAt,
            deletedAt: null,
            syncState: stamp.syncState,
          };
          await scoutDb.players.put(record);
          if (shouldQueueSync(team)) {
            await enqueueOutboxEntry(
              scoutDb,
              'players',
              record.id,
              resolvedTeamId,
              'upsert',
              record,
            );
          }
          return record;
        },
      );
    },

    async softDeletePlayer(playerId) {
      return scoutDb.transaction(
        'rw',
        scoutDb.teams,
        scoutDb.players,
        scoutDb.hero_stats,
        scoutDb.match_picks,
        scoutDb.sync_outbox,
        async () => {
          const player = await scoutDb.players.get(playerId);
          if (!player) return null;
          const team = await scoutDb.teams.get(player.teamId);
          const deletedAt = nowIso();
          const stamp = stampForWrite(player, team);
          const updatedPlayer = {
            ...player,
            deletedAt,
            updatedAt: stamp.updatedAt,
            syncState: stamp.syncState,
          };
          await scoutDb.players.put(updatedPlayer);
          if (shouldQueueSync(team)) {
            await enqueueOutboxEntry(
              scoutDb,
              'players',
              updatedPlayer.id,
              team.id,
              'delete',
              updatedPlayer,
            );
          }

          const [heroStats, matchPicks] = await Promise.all([
            scoutDb.hero_stats.where('playerId').equals(playerId).toArray(),
            scoutDb.match_picks.where('playerId').equals(playerId).toArray(),
          ]);

          await Promise.all([
            tombstoneRows(scoutDb.hero_stats, heroStats, deletedAt, team, scoutDb),
            tombstoneRows(scoutDb.match_picks, matchPicks, deletedAt, team, scoutDb),
          ]);

          return updatedPlayer;
        },
      );
    },

    async upsertHeroStat({ teamId, playerId, heroId, manualGames, manualWins, comfortTier, note }) {
      if (!teamId || !playerId || !heroId) {
        throw new Error('teamId, playerId, and heroId are required.');
      }
      return scoutDb.transaction(
        'rw',
        scoutDb.teams,
        scoutDb.hero_stats,
        scoutDb.sync_outbox,
        async () => {
          const [team, existing] = await Promise.all([
            scoutDb.teams.get(teamId),
            findHeroStatForPair(scoutDb.hero_stats, playerId, heroId),
          ]);
          const reviving = existing != null && !isActive(existing);
          const counts = sanitizeManualCounts(manualGames, manualWins);
          const stamp = stampForWrite(existing, team);
          const record = {
            id: existing?.id ?? createId(),
            teamId,
            playerId,
            heroId,
            manualGames: counts.manualGames,
            manualWins: counts.manualWins,
            // Reset metadata when reviving a tombstoned row so old notes/tiers don't resurrect.
            comfortTier: comfortTier !== undefined ? comfortTier : reviving ? null : (existing?.comfortTier ?? null),
            note: note !== undefined ? String(note) : reviving ? '' : (existing?.note ?? ''),
            createdAt: stamp.createdAt,
            updatedAt: stamp.updatedAt,
            deletedAt: null,
            syncState: stamp.syncState,
          };
          await scoutDb.hero_stats.put(record);
          if (shouldQueueSync(team)) {
            await enqueueOutboxEntry(scoutDb, 'hero_stats', record.id, teamId, 'upsert', record);
          }
          return record;
        },
      );
    },

    async adjustHeroStatDelta(teamId, playerId, heroId, isWin) {
      if (!teamId || !playerId || !heroId) {
        throw new Error('teamId, playerId, and heroId are required.');
      }
      return scoutDb.transaction(
        'rw',
        scoutDb.teams,
        scoutDb.hero_stats,
        scoutDb.sync_outbox,
        async () => {
          const [team, existing] = await Promise.all([
            scoutDb.teams.get(teamId),
            findHeroStatForPair(scoutDb.hero_stats, playerId, heroId),
          ]);
          const activeExisting = isActive(existing) ? existing : null;
          const stamp = stampForWrite(existing, team);
          const nextGames = activeExisting ? clampNonNegativeInt(activeExisting.manualGames) + 1 : 1;
          const nextWins = activeExisting
            ? Math.min(clampNonNegativeInt(activeExisting.manualWins) + (isWin ? 1 : 0), nextGames)
            : isWin
              ? 1
              : 0;
          const record = {
            id: existing?.id ?? createId(),
            teamId,
            playerId,
            heroId,
            manualGames: nextGames,
            manualWins: nextWins,
            comfortTier: activeExisting ? (activeExisting.comfortTier ?? null) : null,
            note: activeExisting ? (activeExisting.note ?? '') : '',
            createdAt: stamp.createdAt,
            updatedAt: stamp.updatedAt,
            deletedAt: null,
            syncState: stamp.syncState,
          };
          await scoutDb.hero_stats.put(record);
          if (shouldQueueSync(team)) {
            await enqueueOutboxEntry(scoutDb, 'hero_stats', record.id, teamId, 'upsert', record);
          }
          return record;
        },
      );
    },

    async softDeleteHeroStat(statId) {
      return scoutDb.transaction(
        'rw',
        scoutDb.teams,
        scoutDb.hero_stats,
        scoutDb.sync_outbox,
        async () => {
          const stat = await scoutDb.hero_stats.get(statId);
          if (!stat) return null;
          const team = await scoutDb.teams.get(stat.teamId);
          const stamp = stampForWrite(stat, team);
          const updated = {
            ...stat,
            deletedAt: nowIso(),
            updatedAt: stamp.updatedAt,
            syncState: stamp.syncState,
          };
          await scoutDb.hero_stats.put(updated);
          if (shouldQueueSync(team)) {
            await enqueueOutboxEntry(scoutDb, 'hero_stats', updated.id, team.id, 'delete', updated);
          }
          return updated;
        },
      );
    },

    async saveMatchWithPicks(matchInput, picksInput = []) {
      if (!matchInput || !VALID_RESULTS.has(matchInput.result)) {
        throw new Error('Match result must be "win" or "loss".');
      }
      return scoutDb.transaction(
        'rw',
        scoutDb.teams,
        scoutDb.matches,
        scoutDb.match_picks,
        scoutDb.sync_outbox,
        async () => {
          const existingMatch = matchInput.id ? await scoutDb.matches.get(matchInput.id) : null;
          const matchId = existingMatch?.id ?? matchInput.id ?? createId();
          const teamId = matchInput.teamId ?? existingMatch?.teamId;
          if (!teamId) throw new Error('Match teamId is required.');
          const team = await scoutDb.teams.get(teamId);
          const stamp = stampForWrite(existingMatch, team);
          const side = VALID_SIDES.has(matchInput.side)
            ? matchInput.side
            : (existingMatch?.side ?? 'unknown');

          const match = {
            id: matchId,
            teamId,
            playedAt: matchInput.playedAt ?? existingMatch?.playedAt ?? nowIso(),
            opponentLabel:
              matchInput.opponentLabel !== undefined
                ? String(matchInput.opponentLabel).trim()
                : (existingMatch?.opponentLabel ?? ''),
            result: matchInput.result,
            side,
            scoutedBans:
              matchInput.scoutedBans !== undefined
                ? normalizeHeroIdList(matchInput.scoutedBans)
                : (existingMatch?.scoutedBans ?? []),
            opponentBans:
              matchInput.opponentBans !== undefined
                ? normalizeHeroIdList(matchInput.opponentBans)
                : (existingMatch?.opponentBans ?? []),
            notes:
              matchInput.notes !== undefined
                ? String(matchInput.notes)
                : (existingMatch?.notes ?? ''),
            createdAt: stamp.createdAt,
            updatedAt: stamp.updatedAt,
            deletedAt: null,
            syncState: stamp.syncState,
          };

          const existingPicks = await scoutDb.match_picks.where('matchId').equals(matchId).toArray();
          const existingById = new Map(existingPicks.map((p) => [p.id, p]));
          const activeByPair = new Map();
          for (const p of existingPicks) {
            if (!isActive(p)) continue;
            const key = `${p.playerId}::${p.heroId}`;
            const bucket = activeByPair.get(key) ?? [];
            bucket.push(p);
            activeByPair.set(key, bucket);
          }

          const keptIds = new Set();
          const savedPicks = [];
          for (const rawPick of picksInput ?? []) {
            if (!rawPick?.playerId || !rawPick?.heroId) continue;
            let prev = rawPick.id ? existingById.get(rawPick.id) ?? null : null;
            if (!prev) {
              const pairBucket = activeByPair.get(`${rawPick.playerId}::${rawPick.heroId}`);
              while (pairBucket?.length) {
                const candidate = pairBucket.shift();
                if (!keptIds.has(candidate.id)) {
                  prev = candidate;
                  break;
                }
              }
            }
            const pickStamp = stampForWrite(prev, team);
            const pick = {
              id: prev?.id ?? rawPick.id ?? createId(),
              teamId,
              matchId,
              playerId: rawPick.playerId,
              heroId: rawPick.heroId,
              kills: 'kills' in rawPick ? normalizeOptionalInt(rawPick.kills) : (prev?.kills ?? null),
              deaths: 'deaths' in rawPick ? normalizeOptionalInt(rawPick.deaths) : (prev?.deaths ?? null),
              assists:
                'assists' in rawPick ? normalizeOptionalInt(rawPick.assists) : (prev?.assists ?? null),
              notes: rawPick.notes !== undefined ? String(rawPick.notes) : (prev?.notes ?? ''),
              createdAt: pickStamp.createdAt,
              updatedAt: pickStamp.updatedAt,
              deletedAt: null,
              syncState: pickStamp.syncState,
            };
            keptIds.add(pick.id);
            savedPicks.push(pick);
          }

          const removedPicks = existingPicks.filter((p) => isActive(p) && !keptIds.has(p.id));
          await scoutDb.matches.put(match);
          if (shouldQueueSync(team)) {
            await enqueueOutboxEntry(scoutDb, 'matches', match.id, teamId, 'upsert', match);
          }
          if (savedPicks.length > 0) {
            await scoutDb.match_picks.bulkPut(savedPicks);
            if (shouldQueueSync(team)) {
              for (const pick of savedPicks) {
                await enqueueOutboxEntry(scoutDb, 'match_picks', pick.id, teamId, 'upsert', pick);
              }
            }
          }
          if (removedPicks.length > 0) {
            await tombstoneRows(scoutDb.match_picks, removedPicks, stamp.updatedAt, team, scoutDb);
          }

          return { match, picks: savedPicks };
        },
      );
    },

    async softDeleteMatch(matchId) {
      return scoutDb.transaction(
        'rw',
        scoutDb.teams,
        scoutDb.matches,
        scoutDb.match_picks,
        scoutDb.sync_outbox,
        async () => {
          const match = await scoutDb.matches.get(matchId);
          if (!match) return null;
          const team = await scoutDb.teams.get(match.teamId);
          const deletedAt = nowIso();
          const stamp = stampForWrite(match, team);
          const updatedMatch = {
            ...match,
            deletedAt,
            updatedAt: stamp.updatedAt,
            syncState: stamp.syncState,
          };
          await scoutDb.matches.put(updatedMatch);
          if (shouldQueueSync(team)) {
            await enqueueOutboxEntry(scoutDb, 'matches', updatedMatch.id, team.id, 'delete', updatedMatch);
          }

          const picks = await scoutDb.match_picks.where('matchId').equals(matchId).toArray();
          await tombstoneRows(scoutDb.match_picks, picks, deletedAt, team, scoutDb);

          return updatedMatch;
        },
      );
    },

    toggleDraftBan(teamId, heroId) {
      return toggleDraftBucket(teamId, heroId, 'bannedHeroIds');
    },

    toggleDraftOurPick(teamId, heroId) {
      return toggleDraftBucket(teamId, heroId, 'ourPickedHeroIds');
    },

    toggleDraftEnemyPick(teamId, heroId) {
      return toggleDraftBucket(teamId, heroId, 'enemyPickedHeroIds');
    },

    async saveTournamentDraft(teamId, tournament) {
      if (!teamId) throw new Error('teamId is required to save tournament draft.');
      const sets = deriveDraftSets(tournament);
      const next = {
        teamId,
        tournament,
        bannedHeroIds: sets.bannedHeroIds,
        ourPickedHeroIds: sets.ourPickedHeroIds,
        enemyPickedHeroIds: sets.enemyPickedHeroIds,
        updatedAt: nowIso(),
      };
      await scoutDb.draft_state.put(next);
      return next;
    },

    async resetDraftState(teamId, meta = {}) {
      const enemySide = typeof meta === 'string' ? meta : meta?.enemySide;
      const next = {
        teamId,
        tournament: {
          enemySide: enemySide === 'blue' ? 'blue' : 'red',
          seriesFormat: meta?.seriesFormat ?? 'BO5',
          gameNumber: meta?.gameNumber ?? 1,
          eventMap: meta?.eventMap ?? 'healing-turtle',
          blueBans: [null, null, null, null, null],
          redBans: [null, null, null, null, null],
          bluePicks: [null, null, null, null, null],
          redPicks: [null, null, null, null, null],
        },
        bannedHeroIds: [],
        ourPickedHeroIds: [],
        enemyPickedHeroIds: [],
        updatedAt: nowIso(),
      };
      await scoutDb.draft_state.put(next);
      return next;
    },

    async exportBackupData(teamId) {
      return scoutDb.transaction(
        'r',
        scoutDb.teams,
        scoutDb.players,
        scoutDb.hero_stats,
        scoutDb.matches,
        scoutDb.match_picks,
        async () => {
          if (teamId) {
            const [team, players, hero_stats, matches, match_picks] = await Promise.all([
              scoutDb.teams.get(teamId),
              scoutDb.players.where('teamId').equals(teamId).toArray(),
              scoutDb.hero_stats.where('teamId').equals(teamId).toArray(),
              scoutDb.matches.where('teamId').equals(teamId).toArray(),
              scoutDb.match_picks.where('teamId').equals(teamId).toArray(),
            ]);
            return buildBackupPayload({
              teams: team ? [team] : [],
              players,
              hero_stats,
              matches,
              match_picks,
            });
          }

          const [teams, players, hero_stats, matches, match_picks] = await Promise.all([
            scoutDb.teams.toArray(),
            scoutDb.players.toArray(),
            scoutDb.hero_stats.toArray(),
            scoutDb.matches.toArray(),
            scoutDb.match_picks.toArray(),
          ]);
          return buildBackupPayload({ teams, players, hero_stats, matches, match_picks });
        },
      );
    },

    async importBackupData(rawJson, { force = false } = {}) {
      const validation = validateBackupPayload(rawJson);
      if (!validation.ok) {
        return { ok: false, error: validation.error };
      }

      const { data } = validation.payload;
      const counts = { inserted: 0, updated: 0, skippedOlder: 0 };

      await scoutDb.transaction(
        'rw',
        scoutDb.teams,
        scoutDb.players,
        scoutDb.hero_stats,
        scoutDb.matches,
        scoutDb.match_picks,
        async () => {
          for (const tableName of SYNCED_TABLES) {
            const table = scoutDb.table(tableName);
            for (const incoming of data[tableName]) {
              const existing = await table.get(incoming.id);
              if (!existing) {
                await table.put(incoming);
                counts.inserted += 1;
                continue;
              }
              const incomingMs = Date.parse(incoming.updatedAt);
              const existingMs = Date.parse(existing.updatedAt);
              const shouldOverwrite =
                force === true ||
                (Number.isFinite(incomingMs) && (!Number.isFinite(existingMs) || incomingMs >= existingMs));
              if (shouldOverwrite) {
                await table.put(incoming);
                counts.updated += 1;
              } else {
                counts.skippedOlder += 1;
              }
            }
          }
        },
      );

      return { ok: true, counts };
    },

    async getStorageStats() {
      return scoutDb.transaction(
        'r',
        scoutDb.teams,
        scoutDb.players,
        scoutDb.matches,
        scoutDb.hero_stats,
        scoutDb.sync_outbox,
        async () => {
          const [teams, players, matches, heroStats, outboxCount] = await Promise.all([
            scoutDb.teams.toArray(),
            scoutDb.players.toArray(),
            scoutDb.matches.toArray(),
            scoutDb.hero_stats.toArray(),
            scoutDb.sync_outbox.count(),
          ]);
          return {
            teamCount: teams.filter(isActive).length,
            playerCount: players.filter(isActive).length,
            matchCount: matches.filter(isActive).length,
            heroStatCount: heroStats.filter(isActive).length,
            outboxCount,
          };
        },
      );
    },
  };
}

export const repo = createRepository(db);
