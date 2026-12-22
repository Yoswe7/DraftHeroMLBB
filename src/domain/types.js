export const LANES = ['EXP', 'Jungle', 'Mid', 'Gold', 'Roam', 'Sub'];

export const COMFORT_TIERS = ['signature', 'comfort', 'pocket'];

export const SHARE_MODES = ['private', 'cloud_private', 'link_viewer', 'link_editor'];

export const BACKUP_VERSION = 1;

/**
 * @typedef {'EXP' | 'Jungle' | 'Mid' | 'Gold' | 'Roam' | 'Sub'} Lane
 * @typedef {'signature' | 'comfort' | 'pocket'} ComfortTier
 * @typedef {'private' | 'cloud_private' | 'link_viewer' | 'link_editor'} ShareMode
 * @typedef {'local' | 'pending' | 'synced'} SyncState
 * @typedef {'win' | 'loss'} MatchResult
 * @typedef {'blue' | 'red' | 'unknown'} MatchSide
 *
 * @typedef {Object} Team
 * @property {string} id
 * @property {string} name
 * @property {string} [tag]
 * @property {string} [region]
 * @property {string} [notes]
 * @property {string | null} [ownerId]
 * @property {ShareMode} shareMode
 * @property {string | null} [shareToken]
 * @property {number} [shareTokenVersion]
 * @property {string} createdAt
 * @property {string} updatedAt
 * @property {string | null} deletedAt
 * @property {SyncState} syncState
 *
 * @typedef {Object} Player
 * @property {string} id
 * @property {string} teamId
 * @property {string} ign
 * @property {Lane} lane
 * @property {number | null} [totalGamesOverride]
 * @property {string} [notes]
 * @property {number} [sortOrder]
 * @property {string} createdAt
 * @property {string} updatedAt
 * @property {string | null} deletedAt
 * @property {SyncState} syncState
 *
 * @typedef {Object} HeroStat
 * @property {string} id
 * @property {string} teamId
 * @property {string} playerId
 * @property {string} heroId
 * @property {number} manualGames
 * @property {number} manualWins
 * @property {ComfortTier | null} [comfortTier]
 * @property {string} [note]
 * @property {string} createdAt
 * @property {string} updatedAt
 * @property {string | null} deletedAt
 * @property {SyncState} syncState
 *
 * @typedef {Object} Match
 * @property {string} id
 * @property {string} teamId
 * @property {string} playedAt
 * @property {string} [opponentLabel]
 * @property {MatchResult} result
 * @property {MatchSide} side
 * @property {string[]} scoutedBans
 * @property {string[]} opponentBans
 * @property {string} [notes]
 * @property {string} createdAt
 * @property {string} updatedAt
 * @property {string | null} deletedAt
 * @property {SyncState} syncState
 *
 * @typedef {Object} MatchPick
 * @property {string} id
 * @property {string} teamId
 * @property {string} matchId
 * @property {string} playerId
 * @property {string} heroId
 * @property {number | null} [kills]
 * @property {number | null} [deaths]
 * @property {number | null} [assists]
 * @property {string} [notes]
 * @property {string} createdAt
 * @property {string} updatedAt
 * @property {string | null} deletedAt
 * @property {SyncState} syncState
 *
 * @typedef {Object} HeroPoolEntry
 * @property {string} heroId
 * @property {string | null} statId
 * @property {number} manualGames
 * @property {number} manualWins
 * @property {number} loggedGames
 * @property {number} loggedWins
 * @property {number} totalGames
 * @property {number} totalWins
 * @property {number | null} winRate
 * @property {number | null} pickRate
 * @property {ComfortTier | null} comfortTier
 * @property {string} note
 *
 * @typedef {Object} PlayerHeroPool
 * @property {number} totalGames
 * @property {number} summedHeroGames
 * @property {boolean} usedOverride
 * @property {HeroPoolEntry[]} heroes
 *
 * @typedef {Object} TeamSummary
 * @property {number} matchCount
 * @property {number} wins
 * @property {number} losses
 * @property {Array<{ heroId: string, games: number, wins: number, winRate: number | null }>} topHeroes
 * @property {Array<{ heroId: string, count: number }>} topScoutedBans
 * @property {Array<{ heroId: string, count: number }>} topOpponentBans
 *
 * @typedef {Object} BackupPayload
 * @property {'mlbb-scout'} app
 * @property {number} version
 * @property {string} exportedAt
 * @property {{ teams: Team[], players: Player[], hero_stats: HeroStat[], matches: Match[], match_picks: MatchPick[] }} data
 */

/**
 * Generate a UUID v4 string.
 * @returns {string}
 */
export function createId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Current UTC ISO-8601 timestamp.
 * @returns {string}
 */
export function nowIso() {
  return new Date().toISOString();
}

/**
 * Sanitize a numeric value to a non-negative integer (NaN, Infinity, negatives -> 0).
 * @param {unknown} value
 * @returns {number}
 */
export function clampNonNegativeInt(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.floor(num);
}
