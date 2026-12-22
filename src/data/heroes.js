import roster from './heroes.json';

/** @typedef {{ id: string, name: string, roles: string[], lanes: string[], short: string, aliases?: string[] }} Hero */

/** @type {{ patch: string, updatedAt: string }} */
export const HERO_ROSTER_META = {
  patch: roster.patch,
  updatedAt: roster.updatedAt,
};

/** @type {Hero[]} */
export const HEROES = roster.heroes;

export const HERO_LANES = ['EXP', 'Jungle', 'Mid', 'Gold', 'Roam'];

const HERO_BY_ID = new Map(HEROES.map((hero) => [hero.id.toLowerCase(), hero]));

function normalize(value) {
  return String(value ?? '').trim().toLowerCase();
}

function compact(value) {
  return normalize(value).replace(/[^a-z0-9]/g, '');
}

function toTitleCase(rawId) {
  const words = normalize(rawId)
    .split(/[-_\s]+/)
    .filter(Boolean);
  if (words.length === 0) return 'Unknown Hero';
  return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

function toInitials(name) {
  const words = name.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  return (words[0]?.slice(0, 2) || '??').toUpperCase();
}

/**
 * Look up a hero by exact ID (case-insensitive). Returns null if not in bundled roster.
 * @param {string | null | undefined} id
 * @returns {Hero | null}
 */
export function getHeroById(id) {
  const key = normalize(id);
  if (!key) return null;
  return HERO_BY_ID.get(key) ?? null;
}

/**
 * Safe display metadata for any hero ID, including unknown future-patch IDs.
 * @param {string | null | undefined} id
 * @returns {Hero & { isUnknown: boolean }}
 */
export function getHeroDisplay(id) {
  const found = getHeroById(id);
  if (found) {
    return { ...found, isUnknown: false };
  }
  const normalizedId = normalize(id);
  const name = toTitleCase(normalizedId);
  return {
    id: normalizedId,
    name,
    roles: ['Unknown'],
    lanes: [],
    short: toInitials(name),
    aliases: [],
    isUnknown: true,
  };
}

function scoreHeroMatch(hero, query) {
  const q = normalize(query);
  if (!q) return 1;
  const qc = compact(q);

  const id = normalize(hero.id);
  const name = normalize(hero.name);
  const nameCompact = compact(name);
  const aliases = (hero.aliases ?? []).map(normalize);

  if (id === q || name === q || aliases.includes(q) || (qc && nameCompact === qc)) {
    return 100;
  }
  if (
    id.startsWith(q) ||
    name.startsWith(q) ||
    aliases.some((alias) => alias.startsWith(q)) ||
    (qc && nameCompact.startsWith(qc))
  ) {
    return 80;
  }
  if (name.split(/[\s'-]+/).some((part) => part.startsWith(q))) {
    return 60;
  }
  if (
    id.includes(q) ||
    name.includes(q) ||
    aliases.some((alias) => alias.includes(q)) ||
    (qc && nameCompact.includes(qc))
  ) {
    return 40;
  }
  if (
    hero.roles.some((role) => normalize(role).includes(q)) ||
    hero.lanes.some((lane) => normalize(lane).includes(q))
  ) {
    return 20;
  }
  return 0;
}

/**
 * Returns true if a hero object or hero ID matches the search query (supports aliases, roles, lanes).
 * @param {Hero | string | null | undefined} heroOrId
 * @param {string | null | undefined} query
 * @returns {boolean}
 */
export function matchesHeroQuery(heroOrId, query) {
  if (!normalize(query)) return true;
  const hero = typeof heroOrId === 'string' || heroOrId == null ? getHeroDisplay(heroOrId) : heroOrId;
  return scoreHeroMatch(hero, query) > 0;
}

/**
 * Search bundled heroes ranked by exact match, prefix, word prefix, substring, then role/lane.
 * @param {string | null | undefined} query
 * @param {number} [limit=12]
 * @returns {Hero[]}
 */
export function searchHeroes(query, limit = 12) {
  const max = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 0;
  if (max === 0) return [];
  if (!normalize(query)) {
    return HEROES.slice(0, max);
  }
  return HEROES.map((hero) => ({ hero, score: scoreHeroMatch(hero, query) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.hero.name.localeCompare(b.hero.name))
    .slice(0, max)
    .map((entry) => entry.hero);
}
