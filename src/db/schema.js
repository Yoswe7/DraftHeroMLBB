import Dexie from 'dexie';

/**
 * Create a Dexie database instance for mlbb-scout.
 * Using a factory allows isolated per-test IndexedDB instances.
 * @param {string} [name='mlbb_scout_db']
 */
export function createScoutDb(name = 'mlbb_scout_db') {
  const scoutDb = new Dexie(name);
  scoutDb.version(1).stores({
    teams: 'id, shareMode, ownerId, deletedAt, syncState, updatedAt',
    players: 'id, teamId, lane, deletedAt, syncState, updatedAt',
    // Non-unique compound index so tombstoned rows can be revived without ConstraintError.
    hero_stats: 'id, teamId, playerId, heroId, [playerId+heroId], deletedAt, syncState, updatedAt',
    matches: 'id, teamId, playedAt, deletedAt, syncState, updatedAt',
    match_picks: 'id, teamId, matchId, playerId, heroId, deletedAt, syncState, updatedAt',
    draft_state: 'teamId, updatedAt',
    sync_outbox: 'id, teamId, entityType, entityId, createdAt',
    sync_cursors: 'teamId',
  });
  return scoutDb;
}

export const db = createScoutDb();
