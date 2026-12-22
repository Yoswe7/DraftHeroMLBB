import { clampNonNegativeInt } from './types.js';

function isActive(record) {
  return record != null && record.deletedAt == null;
}

function sameTeamIfPresent(record, player) {
  return !player?.teamId || !record?.teamId || record.teamId === player.teamId;
}

/**
 * Sort hero pool entries without mutating the input array.
 * Null rates always sort last. Ties break by totalGames desc, then heroId asc.
 * @param {import('./types.js').HeroPoolEntry[]} entries
 * @param {'pickRate' | 'winRate' | 'games'} [sortBy='pickRate']
 * @returns {import('./types.js').HeroPoolEntry[]}
 */
export function sortHeroPool(entries, sortBy = 'pickRate') {
  return [...(entries ?? [])].sort((a, b) => {
    if (sortBy === 'games') {
      const diff = b.totalGames - a.totalGames;
      if (diff !== 0) return diff;
      return a.heroId.localeCompare(b.heroId);
    }

    const field = sortBy === 'winRate' ? 'winRate' : 'pickRate';
    const av = a[field];
    const bv = b[field];
    if (av == null && bv != null) return 1;
    if (av != null && bv == null) return -1;
    if (av != null && bv != null && bv !== av) return bv - av;

    const gamesDiff = b.totalGames - a.totalGames;
    if (gamesDiff !== 0) return gamesDiff;
    return a.heroId.localeCompare(b.heroId);
  });
}

/**
 * Compute a player's combined manual + match-log hero pool stats.
 * All match results are evaluated strictly from the scouted team's perspective.
 * Never depends on the bundled hero roster so unknown future-patch heroIds work cleanly.
 * @param {import('./types.js').Player} player
 * @param {import('./types.js').HeroStat[]} heroStats
 * @param {import('./types.js').Match[]} matches
 * @param {import('./types.js').MatchPick[]} matchPicks
 * @returns {import('./types.js').PlayerHeroPool}
 */
export function computePlayerHeroPool(player, heroStats, matches, matchPicks) {
  if (!player?.id) {
    return { totalGames: 0, summedHeroGames: 0, usedOverride: false, heroes: [] };
  }

  const activeMatches = new Map();
  for (const match of matches ?? []) {
    if (isActive(match) && match.id && sameTeamIfPresent(match, player)) {
      activeMatches.set(match.id, match);
    }
  }

  const byHero = new Map();
  const getOrCreate = (heroId) => {
    let entry = byHero.get(heroId);
    if (!entry) {
      entry = {
        heroId,
        statId: null,
        manualGames: 0,
        manualWins: 0,
        loggedGames: 0,
        loggedWins: 0,
        comfortTier: null,
        note: '',
      };
      byHero.set(heroId, entry);
    }
    return entry;
  };

  for (const stat of heroStats ?? []) {
    if (!isActive(stat) || stat.playerId !== player.id || !stat.heroId || !sameTeamIfPresent(stat, player)) {
      continue;
    }
    const entry = getOrCreate(stat.heroId);
    const manualGames = clampNonNegativeInt(stat.manualGames);
    const manualWins = Math.min(clampNonNegativeInt(stat.manualWins), manualGames);
    entry.manualGames += manualGames;
    entry.manualWins += manualWins;
    entry.statId = stat.id ?? entry.statId;
    if (stat.comfortTier != null) entry.comfortTier = stat.comfortTier;
    if (stat.note) entry.note = stat.note;
  }

  for (const pick of matchPicks ?? []) {
    if (!isActive(pick) || pick.playerId !== player.id || !pick.heroId || !sameTeamIfPresent(pick, player)) {
      continue;
    }
    const match = activeMatches.get(pick.matchId);
    if (!match) continue;
    const entry = getOrCreate(pick.heroId);
    entry.loggedGames += 1;
    if (match.result === 'win') {
      entry.loggedWins += 1;
    }
  }

  let summedHeroGames = 0;
  for (const entry of byHero.values()) {
    summedHeroGames += entry.manualGames + entry.loggedGames;
  }

  const hasOverride =
    player.totalGamesOverride != null &&
    player.totalGamesOverride !== '' &&
    Number.isFinite(Number(player.totalGamesOverride));
  const overrideValue = hasOverride ? clampNonNegativeInt(player.totalGamesOverride) : 0;
  // Never let a stale override drop below actual recorded games (keeps pickRate <= 1).
  const usedOverride = hasOverride && overrideValue > summedHeroGames;
  const totalGames = Math.max(overrideValue, summedHeroGames);

  const heroes = Array.from(byHero.values(), (entry) => {
    const heroTotalGames = entry.manualGames + entry.loggedGames;
    const heroTotalWins = Math.min(entry.manualWins + entry.loggedWins, heroTotalGames);
    return {
      heroId: entry.heroId,
      statId: entry.statId,
      manualGames: entry.manualGames,
      manualWins: entry.manualWins,
      loggedGames: entry.loggedGames,
      loggedWins: entry.loggedWins,
      totalGames: heroTotalGames,
      totalWins: heroTotalWins,
      winRate: heroTotalGames > 0 ? heroTotalWins / heroTotalGames : null,
      pickRate: totalGames > 0 ? heroTotalGames / totalGames : null,
      comfortTier: entry.comfortTier,
      note: entry.note,
    };
  });

  return {
    totalGames,
    summedHeroGames,
    usedOverride,
    heroes: sortHeroPool(heroes, 'pickRate'),
  };
}

function rankCounts(countMap) {
  return Array.from(countMap.entries(), ([heroId, count]) => ({ heroId, count })).sort(
    (a, b) => b.count - a.count || a.heroId.localeCompare(b.heroId),
  );
}

/**
 * Aggregate team-level match record, top played heroes, and ban frequencies.
 * @param {import('./types.js').Player[]} players
 * @param {import('./types.js').HeroStat[]} heroStats
 * @param {import('./types.js').Match[]} matches
 * @param {import('./types.js').MatchPick[]} matchPicks
 * @returns {import('./types.js').TeamSummary}
 */
export function computeTeamSummary(players, heroStats, matches, matchPicks) {
  let matchCount = 0;
  let wins = 0;
  let losses = 0;
  const scoutedBanCounts = new Map();
  const opponentBanCounts = new Map();

  for (const match of matches ?? []) {
    if (!isActive(match)) continue;
    matchCount += 1;
    if (match.result === 'win') wins += 1;
    else if (match.result === 'loss') losses += 1;

    for (const heroId of match.scoutedBans ?? []) {
      if (typeof heroId === 'string' && heroId.trim()) {
        scoutedBanCounts.set(heroId, (scoutedBanCounts.get(heroId) ?? 0) + 1);
      }
    }
    for (const heroId of match.opponentBans ?? []) {
      if (typeof heroId === 'string' && heroId.trim()) {
        opponentBanCounts.set(heroId, (opponentBanCounts.get(heroId) ?? 0) + 1);
      }
    }
  }

  const heroTotals = new Map();
  for (const player of players ?? []) {
    if (!isActive(player)) continue;
    const pool = computePlayerHeroPool(player, heroStats, matches, matchPicks);
    for (const entry of pool.heroes) {
      const prev = heroTotals.get(entry.heroId) ?? { heroId: entry.heroId, games: 0, wins: 0 };
      prev.games += entry.totalGames;
      prev.wins += entry.totalWins;
      heroTotals.set(entry.heroId, prev);
    }
  }

  const topHeroes = Array.from(heroTotals.values(), (row) => ({
    heroId: row.heroId,
    games: row.games,
    wins: row.wins,
    winRate: row.games > 0 ? row.wins / row.games : null,
  })).sort((a, b) => b.games - a.games || b.wins - a.wins || a.heroId.localeCompare(b.heroId));

  return {
    matchCount,
    wins,
    losses,
    topHeroes,
    topScoutedBans: rankCounts(scoutedBanCounts),
    topOpponentBans: rankCounts(opponentBanCounts),
  };
}
