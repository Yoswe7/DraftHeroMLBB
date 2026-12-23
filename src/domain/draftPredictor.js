import { getHeroById } from '../data/heroes.js';
import { computePlayerHeroPool } from './stats.js';

export const CORE_LANES = ['EXP', 'Jungle', 'Mid', 'Gold', 'Roam'];

export const EVENT_MAPS = [
  {
    id: 'healing-turtle',
    name: 'Healing Turtle',
    hint: 'Favors sustain & early turtle-contest skirmishers',
  },
  {
    id: 'revealing-wisp',
    name: 'Revealing Wisp',
    hint: 'Rewards vision control, roamer priority & bush-checkers',
  },
  {
    id: 'flying-clouds',
    name: 'Flying Clouds',
    hint: 'Boosts fast map rotations & side-lane split pressure',
  },
  {
    id: 'golden-turret',
    name: 'Golden Turret',
    hint: 'Accelerates early gold-lane siege & plate pushers',
  },
];

export const SERIES_FORMATS = ['BO1', 'BO3', 'BO5', 'BO7'];

// Global pick numbers in standard 10-pick MLBB tournament order (1..10).
export const BLUE_PICK_NUMBERS = [1, 4, 5, 8, 9];
export const RED_PICK_NUMBERS = [2, 3, 6, 7, 10];

/**
 * Standard 5v5 MLBB tournament draft order (MPL / M-Series: 10 bans, 10 picks).
 */
export const DRAFT_STEPS = [
  { id: 'blue-ban-0', phase: 1, side: 'blue', type: 'ban', index: 0, label: 'B1' },
  { id: 'red-ban-0', phase: 1, side: 'red', type: 'ban', index: 0, label: 'B1' },
  { id: 'blue-ban-1', phase: 1, side: 'blue', type: 'ban', index: 1, label: 'B2' },
  { id: 'red-ban-1', phase: 1, side: 'red', type: 'ban', index: 1, label: 'B2' },
  { id: 'blue-ban-2', phase: 1, side: 'blue', type: 'ban', index: 2, label: 'B3' },
  { id: 'red-ban-2', phase: 1, side: 'red', type: 'ban', index: 2, label: 'B3' },

  { id: 'blue-pick-0', phase: 1, side: 'blue', type: 'pick', index: 0, label: 'P1' },
  { id: 'red-pick-0', phase: 1, side: 'red', type: 'pick', index: 0, label: 'P1' },
  { id: 'red-pick-1', phase: 1, side: 'red', type: 'pick', index: 1, label: 'P2' },
  { id: 'blue-pick-1', phase: 1, side: 'blue', type: 'pick', index: 1, label: 'P2' },
  { id: 'blue-pick-2', phase: 1, side: 'blue', type: 'pick', index: 2, label: 'P3' },
  { id: 'red-pick-2', phase: 1, side: 'red', type: 'pick', index: 2, label: 'P3' },

  { id: 'red-ban-3', phase: 2, side: 'red', type: 'ban', index: 3, label: 'B4' },
  { id: 'blue-ban-3', phase: 2, side: 'blue', type: 'ban', index: 3, label: 'B4' },
  { id: 'red-ban-4', phase: 2, side: 'red', type: 'ban', index: 4, label: 'B5' },
  { id: 'blue-ban-4', phase: 2, side: 'blue', type: 'ban', index: 4, label: 'B5' },

  { id: 'red-pick-3', phase: 2, side: 'red', type: 'pick', index: 3, label: 'P4' },
  { id: 'blue-pick-3', phase: 2, side: 'blue', type: 'pick', index: 3, label: 'P4' },
  { id: 'blue-pick-4', phase: 2, side: 'blue', type: 'pick', index: 4, label: 'P5' },
  { id: 'red-pick-4', phase: 2, side: 'red', type: 'pick', index: 4, label: 'P5' },
];

const COMFORT_BONUS = {
  signature: 0.28,
  comfort: 0.14,
  pocket: 0.05,
};

function createEmptySlots() {
  return [null, null, null, null, null];
}

function normalizeSlotList(list) {
  const out = createEmptySlots();
  if (!Array.isArray(list)) return out;
  for (let i = 0; i < 5; i += 1) {
    out[i] = list[i] ?? null;
  }
  return out;
}

export function createEmptyTournamentDraft(enemySide = 'red', meta = {}) {
  return {
    enemySide: enemySide === 'blue' ? 'blue' : 'red',
    seriesFormat: SERIES_FORMATS.includes(meta.seriesFormat) ? meta.seriesFormat : 'BO5',
    gameNumber: Number.isFinite(Number(meta.gameNumber)) && Number(meta.gameNumber) >= 1 ? Number(meta.gameNumber) : 1,
    eventMap: EVENT_MAPS.some((m) => m.id === meta.eventMap) ? meta.eventMap : 'healing-turtle',
    blueBans: createEmptySlots(),
    redBans: createEmptySlots(),
    bluePicks: createEmptySlots(),
    redPicks: createEmptySlots(),
  };
}

/**
 * Normalize a persisted draft_state row into a valid tournament draft structure.
 * Migrates Phase 1 flat bannedHeroIds/ourPickedHeroIds/enemyPickedHeroIds seamlessly.
 */
export function normalizeTournamentDraft(draftState) {
  if (draftState?.tournament) {
    const t = draftState.tournament;
    return {
      enemySide: t.enemySide === 'blue' ? 'blue' : 'red',
      seriesFormat: SERIES_FORMATS.includes(t.seriesFormat) ? t.seriesFormat : 'BO5',
      gameNumber: Number.isFinite(Number(t.gameNumber)) && Number(t.gameNumber) >= 1 ? Number(t.gameNumber) : 1,
      eventMap: EVENT_MAPS.some((m) => m.id === t.eventMap) ? t.eventMap : 'healing-turtle',
      blueBans: normalizeSlotList(t.blueBans),
      redBans: normalizeSlotList(t.redBans),
      bluePicks: normalizeSlotList(t.bluePicks),
      redPicks: normalizeSlotList(t.redPicks),
    };
  }
  const base = createEmptyTournamentDraft('red');
  if (!draftState) return base;
  const banned = Array.isArray(draftState.bannedHeroIds) ? draftState.bannedHeroIds : [];
  banned.slice(0, 5).forEach((heroId, idx) => {
    base.blueBans[idx] = heroId;
  });
  banned.slice(5, 10).forEach((heroId, idx) => {
    base.redBans[idx] = heroId;
  });
  (draftState.ourPickedHeroIds ?? []).slice(0, 5).forEach((heroId, idx) => {
    base.bluePicks[idx] = { heroId, lane: null };
  });
  (draftState.enemyPickedHeroIds ?? []).slice(0, 5).forEach((heroId, idx) => {
    base.redPicks[idx] = { heroId, lane: null };
  });
  return base;
}

export function getSlotValue(draft, step) {
  if (!draft || !step) return null;
  if (step.type === 'ban') {
    return step.side === 'blue' ? draft.blueBans[step.index] : draft.redBans[step.index];
  }
  return step.side === 'blue' ? draft.bluePicks[step.index] : draft.redPicks[step.index];
}

export function getSlotHeroId(slot) {
  if (!slot) return null;
  return typeof slot === 'string' ? slot : slot.heroId ?? null;
}

export function getNextDraftStep(draft) {
  for (const step of DRAFT_STEPS) {
    if (!getSlotHeroId(getSlotValue(draft, step))) return step;
  }
  return null;
}

export function getUsedHeroIds(draft) {
  const used = new Set();
  if (!draft) return used;
  for (const id of draft.blueBans ?? []) if (id) used.add(id);
  for (const id of draft.redBans ?? []) if (id) used.add(id);
  for (const slot of draft.bluePicks ?? []) {
    const id = getSlotHeroId(slot);
    if (id) used.add(id);
  }
  for (const slot of draft.redPicks ?? []) {
    const id = getSlotHeroId(slot);
    if (id) used.add(id);
  }
  return used;
}

export function deriveDraftSets(draft) {
  const banned = new Set();
  const ours = new Set();
  const enemy = new Set();
  const safe = draft ?? createEmptyTournamentDraft('red');
  for (const id of safe.blueBans) if (id) banned.add(id);
  for (const id of safe.redBans) if (id) banned.add(id);

  const enemyPicks = safe.enemySide === 'blue' ? safe.bluePicks : safe.redPicks;
  const ourPicks = safe.enemySide === 'blue' ? safe.redPicks : safe.bluePicks;

  for (const slot of ourPicks) {
    const id = getSlotHeroId(slot);
    if (id) ours.add(id);
  }
  for (const slot of enemyPicks) {
    const id = getSlotHeroId(slot);
    if (id) enemy.add(id);
  }

  return {
    bannedHeroIds: [...banned],
    ourPickedHeroIds: [...ours],
    enemyPickedHeroIds: [...enemy],
  };
}

/**
 * Remove a heroId from any slot in the draft before placing it in a new slot.
 */
export function setDraftSlot(draft, step, heroId, lane = null) {
  const next = {
    enemySide: draft.enemySide,
    seriesFormat: draft.seriesFormat ?? 'BO5',
    gameNumber: draft.gameNumber ?? 1,
    eventMap: draft.eventMap ?? 'healing-turtle',
    blueBans: [...draft.blueBans],
    redBans: [...draft.redBans],
    bluePicks: draft.bluePicks.map((p) => (p ? { ...p } : null)),
    redPicks: draft.redPicks.map((p) => (p ? { ...p } : null)),
  };

  if (heroId) {
    next.blueBans = next.blueBans.map((id) => (id === heroId ? null : id));
    next.redBans = next.redBans.map((id) => (id === heroId ? null : id));
    next.bluePicks = next.bluePicks.map((p) => (p?.heroId === heroId ? null : p));
    next.redPicks = next.redPicks.map((p) => (p?.heroId === heroId ? null : p));
  }

  if (step.type === 'ban') {
    if (step.side === 'blue') next.blueBans[step.index] = heroId || null;
    else next.redBans[step.index] = heroId || null;
  } else {
    const value = heroId ? { heroId, lane: lane || null } : null;
    if (step.side === 'blue') next.bluePicks[step.index] = value;
    else next.redPicks[step.index] = value;
  }

  return next;
}

export function setPickSlotLane(draft, side, index, lane) {
  const key = side === 'blue' ? 'bluePicks' : 'redPicks';
  const current = draft[key][index];
  if (!current) return draft;
  const nextList = draft[key].map((p, i) => (i === index ? { ...p, lane: lane || null } : p ? { ...p } : null));
  return {
    ...draft,
    [key]: nextList,
  };
}

/**
 * Infer a default lane for a hero based on the enemy team's hero pools,
 * falling back to the hero's bundled primary lane.
 */
export function inferHeroLane(heroId, playerPools) {
  let bestLane = null;
  let bestGames = -1;
  for (const board of playerPools) {
    if (!CORE_LANES.includes(board.player.lane)) continue;
    const hit = board.heroes.find((h) => h.heroId === heroId);
    if (hit && hit.totalGames > bestGames) {
      bestGames = hit.totalGames;
      bestLane = board.player.lane;
    }
  }
  if (bestLane) return bestLane;
  const hero = getHeroById(heroId);
  const bundled = hero?.lanes?.find((lane) => CORE_LANES.includes(lane));
  return bundled ?? null;
}

function buildPairCounts(matches, matchPicks) {
  const activeMatchIds = new Set(
    (matches ?? []).filter((m) => m.deletedAt == null).map((m) => m.id),
  );
  const heroesByMatch = new Map();
  for (const pick of matchPicks ?? []) {
    if (pick.deletedAt != null || !activeMatchIds.has(pick.matchId)) continue;
    const set = heroesByMatch.get(pick.matchId) ?? new Set();
    set.add(pick.heroId);
    heroesByMatch.set(pick.matchId, set);
  }
  const pairCounts = new Map();
  for (const heroSet of heroesByMatch.values()) {
    const heroes = [...heroSet];
    for (let i = 0; i < heroes.length; i += 1) {
      for (let j = 0; j < heroes.length; j += 1) {
        if (i === j) continue;
        const key = `${heroes[i]}::${heroes[j]}`;
        pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1);
      }
    }
  }
  return pairCounts;
}

/**
 * Predict the enemy's most likely next picks (or highest-threat bans) given the live draft state.
 * Pure, deterministic, 100% offline.
 */
export function predictEnemyActions({
  draft,
  players = [],
  heroStats = [],
  matches = [],
  matchPicks = [],
  mode = 'pick',
  includeFilledLanes = false,
  limit = 6,
}) {
  const activePlayers = players.filter((p) => p.deletedAt == null);
  const playerPools = activePlayers.map((player) => {
    const pool = computePlayerHeroPool(player, heroStats, matches, matchPicks);
    return { player, heroes: pool.heroes, totalGames: pool.totalGames };
  });

  const used = getUsedHeroIds(draft);
  const enemyPicks = draft.enemySide === 'blue' ? draft.bluePicks : draft.redPicks;
  const lockedEnemyHeroes = [];
  const filledLanes = new Set();

  for (const slot of enemyPicks) {
    if (!slot?.heroId) continue;
    lockedEnemyHeroes.push(slot.heroId);
    const lane = CORE_LANES.includes(slot.lane)
      ? slot.lane
      : inferHeroLane(slot.heroId, playerPools);
    if (lane) filledLanes.add(lane);
  }

  const openLanes = CORE_LANES.filter((lane) => !filledLanes.has(lane));
  const pairCounts = buildPairCounts(matches, matchPicks);

  const byHero = new Map();

  for (const { player, heroes } of playerPools) {
    const isCoreLane = CORE_LANES.includes(player.lane);
    const isLaneOpen = !isCoreLane || !filledLanes.has(player.lane);
    if (!includeFilledLanes && isCoreLane && !isLaneOpen) continue;

    for (const entry of heroes) {
      if (used.has(entry.heroId)) continue;
      if (entry.totalGames <= 0 && !entry.comfortTier) continue;

      const pickRate = entry.pickRate ?? 0;
      const winRate = entry.winRate ?? 0.5;
      // Smooth win rate toward 50% with 3 prior games so a 1/1 hero doesn't outrank proven staples.
      const smoothedWr = (entry.totalWins + 1.5) / (entry.totalGames + 3);
      const sampleBoost = Math.min(entry.totalGames / 12, 1) * 0.16;
      const comfortBonus = entry.comfortTier ? (COMFORT_BONUS[entry.comfortTier] ?? 0) : 0;
      const openBonus = isLaneOpen ? 0.15 : 0;

      let bestPairedHero = null;
      let bestPairCount = 0;
      for (const lockedId of lockedEnemyHeroes) {
        const count = pairCounts.get(`${entry.heroId}::${lockedId}`) ?? 0;
        if (count > bestPairCount) {
          bestPairCount = count;
          bestPairedHero = lockedId;
        }
      }
      const pairBonus = bestPairCount > 0 ? Math.min(bestPairCount * 0.08, 0.24) : 0;

      const score =
        mode === 'ban'
          ? pickRate * 0.35 + smoothedWr * 0.3 + comfortBonus * 1.15 + sampleBoost + openBonus + pairBonus
          : pickRate * 0.45 + smoothedWr * 0.25 + comfortBonus + sampleBoost + openBonus + pairBonus;

      const candidate = {
        heroId: entry.heroId,
        playerId: player.id,
        playerIgn: player.ign,
        lane: player.lane,
        isLaneOpen,
        pickRate: entry.pickRate,
        winRate: entry.winRate,
        totalGames: entry.totalGames,
        totalWins: entry.totalWins,
        comfortTier: entry.comfortTier ?? null,
        pairedWith: bestPairedHero,
        pairCount: bestPairCount,
        score,
        rawWinRate: winRate,
      };

      const prev = byHero.get(entry.heroId);
      if (!prev || candidate.score > prev.score) {
        byHero.set(entry.heroId, candidate);
      }
    }
  }

  const predictions = [...byHero.values()]
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.totalGames !== a.totalGames) return b.totalGames - a.totalGames;
      return a.heroId.localeCompare(b.heroId);
    })
    .slice(0, limit);

  return {
    predictions,
    openLanes,
    filledLanes: [...filledLanes],
  };
}
