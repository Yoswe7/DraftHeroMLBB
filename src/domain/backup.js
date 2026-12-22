import { BACKUP_VERSION, nowIso } from './types.js';

const APP_ID = 'mlbb-scout';
const REQUIRED_TABLES = ['teams', 'players', 'hero_stats', 'matches', 'match_picks'];
const VALID_RESULTS = new Set(['win', 'loss']);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * Build a versioned JSON-serializable backup payload.
 * @param {{ teams?: any[], players?: any[], hero_stats?: any[], matches?: any[], match_picks?: any[] }} collections
 * @returns {import('./types.js').BackupPayload}
 */
export function buildBackupPayload({
  teams = [],
  players = [],
  hero_stats = [],
  matches = [],
  match_picks = [],
} = {}) {
  return {
    app: APP_ID,
    version: BACKUP_VERSION,
    exportedAt: nowIso(),
    data: {
      teams: [...teams],
      players: [...players],
      hero_stats: [...hero_stats],
      matches: [...matches],
      match_picks: [...match_picks],
    },
  };
}

/**
 * Strictly validate an imported backup payload (string or parsed object),
 * including schema checks and cross-reference checks for orphaned child rows.
 * @param {unknown} raw
 * @returns {{ ok: true, payload: import('./types.js').BackupPayload } | { ok: false, error: string }}
 */
export function validateBackupPayload(raw) {
  let parsed = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      return { ok: false, error: `Invalid JSON: ${err instanceof Error ? err.message : 'parse failed'}` };
    }
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, error: 'Backup payload must be a JSON object.' };
  }
  if (parsed.app !== APP_ID) {
    return { ok: false, error: `Unrecognized backup app "${String(parsed.app)}". Expected "${APP_ID}".` };
  }
  if (parsed.version !== BACKUP_VERSION) {
    return {
      ok: false,
      error: `Unsupported backup version "${String(parsed.version)}". Expected ${BACKUP_VERSION}.`,
    };
  }
  if (!isPlainObject(parsed.data)) {
    return { ok: false, error: 'Backup payload is missing a "data" object.' };
  }

  for (const table of REQUIRED_TABLES) {
    if (!Array.isArray(parsed.data[table])) {
      return { ok: false, error: `Backup "data.${table}" must be an array.` };
    }
  }

  const { teams, players, hero_stats, matches, match_picks } = parsed.data;
  const teamIds = new Set();
  for (let i = 0; i < teams.length; i += 1) {
    const row = teams[i];
    if (!isPlainObject(row) || !isNonEmptyString(row.id)) {
      return { ok: false, error: `teams[${i}] must be an object with a non-empty string "id".` };
    }
    if (!isNonEmptyString(row.name)) {
      return { ok: false, error: `teams[${i}] is missing a non-empty "name".` };
    }
    if (teamIds.has(row.id)) {
      return { ok: false, error: `Duplicate team id "${row.id}" in backup.` };
    }
    teamIds.add(row.id);
  }

  const playerTeamById = new Map();
  for (let i = 0; i < players.length; i += 1) {
    const row = players[i];
    if (!isPlainObject(row) || !isNonEmptyString(row.id) || !isNonEmptyString(row.teamId)) {
      return { ok: false, error: `players[${i}] must include non-empty "id" and "teamId".` };
    }
    if (playerTeamById.has(row.id)) {
      return { ok: false, error: `Duplicate player id "${row.id}" in backup.` };
    }
    if (!teamIds.has(row.teamId)) {
      return { ok: false, error: `players[${i}] references unknown teamId "${row.teamId}".` };
    }
    playerTeamById.set(row.id, row.teamId);
  }

  const matchTeamById = new Map();
  for (let i = 0; i < matches.length; i += 1) {
    const row = matches[i];
    if (!isPlainObject(row) || !isNonEmptyString(row.id) || !isNonEmptyString(row.teamId)) {
      return { ok: false, error: `matches[${i}] must include non-empty "id" and "teamId".` };
    }
    if (matchTeamById.has(row.id)) {
      return { ok: false, error: `Duplicate match id "${row.id}" in backup.` };
    }
    if (!teamIds.has(row.teamId)) {
      return { ok: false, error: `matches[${i}] references unknown teamId "${row.teamId}".` };
    }
    if (!VALID_RESULTS.has(row.result)) {
      return {
        ok: false,
        error: `matches[${i}] has invalid result "${String(row.result)}". Expected "win" or "loss".`,
      };
    }
    matchTeamById.set(row.id, row.teamId);
  }

  const heroStatIds = new Set();
  for (let i = 0; i < hero_stats.length; i += 1) {
    const row = hero_stats[i];
    if (
      !isPlainObject(row) ||
      !isNonEmptyString(row.id) ||
      !isNonEmptyString(row.teamId) ||
      !isNonEmptyString(row.playerId) ||
      !isNonEmptyString(row.heroId)
    ) {
      return {
        ok: false,
        error: `hero_stats[${i}] must include non-empty "id", "teamId", "playerId", and "heroId".`,
      };
    }
    if (heroStatIds.has(row.id)) {
      return { ok: false, error: `Duplicate hero_stat id "${row.id}" in backup.` };
    }
    if (!teamIds.has(row.teamId)) {
      return { ok: false, error: `hero_stats[${i}] references unknown teamId "${row.teamId}".` };
    }
    if (!playerTeamById.has(row.playerId)) {
      return { ok: false, error: `hero_stats[${i}] references unknown playerId "${row.playerId}".` };
    }
    if (playerTeamById.get(row.playerId) !== row.teamId) {
      return { ok: false, error: `hero_stats[${i}] teamId "${row.teamId}" does not match player's team.` };
    }
    heroStatIds.add(row.id);
  }

  const matchPickIds = new Set();
  for (let i = 0; i < match_picks.length; i += 1) {
    const row = match_picks[i];
    if (
      !isPlainObject(row) ||
      !isNonEmptyString(row.id) ||
      !isNonEmptyString(row.teamId) ||
      !isNonEmptyString(row.matchId) ||
      !isNonEmptyString(row.playerId) ||
      !isNonEmptyString(row.heroId)
    ) {
      return {
        ok: false,
        error: `match_picks[${i}] must include non-empty "id", "teamId", "matchId", "playerId", and "heroId".`,
      };
    }
    if (matchPickIds.has(row.id)) {
      return { ok: false, error: `Duplicate match_pick id "${row.id}" in backup.` };
    }
    if (!teamIds.has(row.teamId)) {
      return { ok: false, error: `match_picks[${i}] references unknown teamId "${row.teamId}".` };
    }
    if (!matchTeamById.has(row.matchId)) {
      return { ok: false, error: `match_picks[${i}] references unknown matchId "${row.matchId}".` };
    }
    if (!playerTeamById.has(row.playerId)) {
      return { ok: false, error: `match_picks[${i}] references unknown playerId "${row.playerId}".` };
    }
    if (matchTeamById.get(row.matchId) !== row.teamId || playerTeamById.get(row.playerId) !== row.teamId) {
      return { ok: false, error: `match_picks[${i}] teamId "${row.teamId}" does not match match/player team.` };
    }
    matchPickIds.add(row.id);
  }

  return { ok: true, payload: /** @type {import('./types.js').BackupPayload} */ (parsed) };
}
