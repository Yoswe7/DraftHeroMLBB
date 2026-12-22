const COLUMN_MAPS = {
  teams: {
    id: 'id',
    name: 'name',
    tag: 'tag',
    region: 'region',
    notes: 'notes',
    ownerId: 'owner_id',
    shareMode: 'share_mode',
    shareToken: 'share_token',
    shareTokenVersion: 'share_token_version',
    createdAt: 'created_at',
    updatedAt: 'updated_at',
    deletedAt: 'deleted_at',
  },
  players: {
    id: 'id',
    teamId: 'team_id',
    ign: 'ign',
    lane: 'lane',
    totalGamesOverride: 'total_games_override',
    notes: 'notes',
    sortOrder: 'sort_order',
    createdAt: 'created_at',
    updatedAt: 'updated_at',
    deletedAt: 'deleted_at',
  },
  hero_stats: {
    id: 'id',
    teamId: 'team_id',
    playerId: 'player_id',
    heroId: 'hero_id',
    manualGames: 'manual_games',
    manualWins: 'manual_wins',
    comfortTier: 'comfort_tier',
    note: 'note',
    createdAt: 'created_at',
    updatedAt: 'updated_at',
    deletedAt: 'deleted_at',
  },
  matches: {
    id: 'id',
    teamId: 'team_id',
    playedAt: 'played_at',
    opponentLabel: 'opponent_label',
    result: 'result',
    side: 'side',
    scoutedBans: 'scouted_bans',
    opponentBans: 'opponent_bans',
    notes: 'notes',
    createdAt: 'created_at',
    updatedAt: 'updated_at',
    deletedAt: 'deleted_at',
  },
  match_picks: {
    id: 'id',
    teamId: 'team_id',
    matchId: 'match_id',
    playerId: 'player_id',
    heroId: 'hero_id',
    kills: 'kills',
    deaths: 'deaths',
    assists: 'assists',
    notes: 'notes',
    createdAt: 'created_at',
    updatedAt: 'updated_at',
    deletedAt: 'deleted_at',
  },
  team_members: {
    teamId: 'team_id',
    userId: 'user_id',
    email: 'email',
    role: 'role',
    accessSource: 'access_source',
    tokenVersion: 'token_version',
    joinedAt: 'joined_at',
  },
  team_invites: {
    id: 'id',
    teamId: 'team_id',
    email: 'email',
    role: 'role',
    invitedBy: 'invited_by',
    createdAt: 'created_at',
    acceptedAt: 'accepted_at',
  },
};

const SYNCED_ENTITY_TABLES = new Set(['teams', 'players', 'hero_stats', 'matches', 'match_picks']);

function getColumnMap(table) {
  const map = COLUMN_MAPS[table];
  if (!map) throw new Error(`Unknown sync table: "${table}".`);
  return map;
}

export const REMOTE_SELECT_COLUMNS = Object.fromEntries(
  Object.entries(COLUMN_MAPS).map(([table, map]) => [table, Object.values(map).join(', ')]),
);

/**
 * Convert a local camelCase row into a Postgres snake_case payload.
 * Strips local-only fields such as `syncState`.
 * @param {keyof typeof COLUMN_MAPS} table
 * @param {Record<string, any>} localRow
 * @returns {Record<string, any>}
 */
export function toRemoteRow(table, localRow) {
  const map = getColumnMap(table);
  const remote = {};
  for (const [localKey, remoteKey] of Object.entries(map)) {
    if (localRow && localRow[localKey] !== undefined) {
      remote[remoteKey] = localRow[localKey];
    }
  }
  return remote;
}

/**
 * Convert a Postgres snake_case row into a local camelCase record.
 * Attaches `syncState` for synced entity tables.
 * @param {keyof typeof COLUMN_MAPS} table
 * @param {Record<string, any>} remoteRow
 * @param {'local' | 'pending' | 'synced' | 'revoked'} [extraSyncState='synced']
 * @returns {Record<string, any>}
 */
export function fromRemoteRow(table, remoteRow, extraSyncState = 'synced') {
  const map = getColumnMap(table);
  const local = {};
  for (const [localKey, remoteKey] of Object.entries(map)) {
    if (remoteRow && remoteRow[remoteKey] !== undefined) {
      local[localKey] = remoteRow[remoteKey];
    }
  }
  if (table === 'matches') {
    if (!Array.isArray(local.scoutedBans)) local.scoutedBans = [];
    if (!Array.isArray(local.opponentBans)) local.opponentBans = [];
  }
  if (SYNCED_ENTITY_TABLES.has(table)) {
    local.syncState = extraSyncState;
  }
  return local;
}
