import { describe, expect, it } from 'vitest';
import { computePlayerHeroPool, computeTeamSummary, sortHeroPool } from './stats.js';
import { isScreenshotImportConfigured, parseDraftScreenshot } from '../adapters/screenshotImport.js';

const basePlayer = {
  id: 'p1',
  teamId: 't1',
  ign: 'Kairi',
  lane: 'Jungle',
  totalGamesOverride: null,
  deletedAt: null,
};

describe('computePlayerHeroPool', () => {
  it('combines manual stats and match logs using scouted-team perspective', () => {
    const heroStats = [
      {
        id: 'hs1',
        teamId: 't1',
        playerId: 'p1',
        heroId: 'fanny',
        manualGames: 4,
        manualWins: 3,
        comfortTier: 'signature',
        note: 'Always respect ban',
        deletedAt: null,
      },
      {
        id: 'hs2',
        teamId: 't1',
        playerId: 'p1',
        heroId: 'hayabusa',
        manualGames: 2,
        manualWins: 1,
        comfortTier: 'comfort',
        deletedAt: null,
      },
    ];
    const matches = [
      { id: 'm1', teamId: 't1', result: 'win', deletedAt: null },
      { id: 'm2', teamId: 't1', result: 'loss', deletedAt: null },
      { id: 'm3', teamId: 't1', result: 'win', deletedAt: null },
    ];
    const matchPicks = [
      { id: 'mp1', teamId: 't1', matchId: 'm1', playerId: 'p1', heroId: 'fanny', deletedAt: null },
      { id: 'mp2', teamId: 't1', matchId: 'm2', playerId: 'p1', heroId: 'fanny', deletedAt: null },
      { id: 'mp3', teamId: 't1', matchId: 'm3', playerId: 'p1', heroId: 'ling', deletedAt: null },
    ];

    const pool = computePlayerHeroPool(basePlayer, heroStats, matches, matchPicks);
    expect(pool.totalGames).toBe(9);
    expect(pool.summedHeroGames).toBe(9);
    expect(pool.usedOverride).toBe(false);

    const fanny = pool.heroes.find((h) => h.heroId === 'fanny');
    expect(fanny).toMatchObject({
      statId: 'hs1',
      manualGames: 4,
      manualWins: 3,
      loggedGames: 2,
      loggedWins: 1,
      totalGames: 6,
      totalWins: 4,
      comfortTier: 'signature',
      note: 'Always respect ban',
    });
    expect(fanny.winRate).toBeCloseTo(4 / 6);
    expect(fanny.pickRate).toBeCloseTo(6 / 9);

    const ling = pool.heroes.find((h) => h.heroId === 'ling');
    expect(ling).toMatchObject({
      statId: null,
      loggedGames: 1,
      loggedWins: 1,
      totalGames: 1,
      totalWins: 1,
      winRate: 1,
    });
    expect(ling.pickRate).toBeCloseTo(1 / 9);
  });

  it('excludes soft-deleted heroStats, matches, and matchPicks', () => {
    const heroStats = [
      { id: 'hs1', teamId: 't1', playerId: 'p1', heroId: 'fanny', manualGames: 5, manualWins: 4, deletedAt: '2026-01-01T00:00:00.000Z' },
      { id: 'hs2', teamId: 't1', playerId: 'p1', heroId: 'ling', manualGames: 2, manualWins: 1, deletedAt: null },
    ];
    const matches = [
      { id: 'm1', teamId: 't1', result: 'win', deletedAt: '2026-01-02T00:00:00.000Z' },
      { id: 'm2', teamId: 't1', result: 'win', deletedAt: null },
    ];
    const matchPicks = [
      { id: 'mp1', teamId: 't1', matchId: 'm1', playerId: 'p1', heroId: 'ling', deletedAt: null },
      { id: 'mp2', teamId: 't1', matchId: 'm2', playerId: 'p1', heroId: 'ling', deletedAt: '2026-01-03T00:00:00.000Z' },
      { id: 'mp3', teamId: 't1', matchId: 'm2', playerId: 'p1', heroId: 'joy', deletedAt: null },
    ];

    const pool = computePlayerHeroPool(basePlayer, heroStats, matches, matchPicks);
    expect(pool.totalGames).toBe(3);
    expect(pool.heroes.map((h) => h.heroId).sort()).toEqual(['joy', 'ling']);
    expect(pool.heroes.find((h) => h.heroId === 'ling')).toMatchObject({ totalGames: 2, totalWins: 1 });
  });

  it('returns null (never NaN) for zero-game rates and clamps invalid manual counts', () => {
    const heroStats = [
      { id: 'hs1', teamId: 't1', playerId: 'p1', heroId: 'nolan', manualGames: 0, manualWins: 0, deletedAt: null },
      { id: 'hs2', teamId: 't1', playerId: 'p1', heroId: 'suyou', manualGames: 3, manualWins: 9, deletedAt: null },
      { id: 'hs3', teamId: 't1', playerId: 'p1', heroId: 'hayabusa', manualGames: -4, manualWins: -2, deletedAt: null },
      { id: 'hs4', teamId: 't1', playerId: 'p1', heroId: 'ling', manualGames: Number.NaN, manualWins: Number.NaN, deletedAt: null },
    ];

    const pool = computePlayerHeroPool(basePlayer, heroStats, [], []);
    expect(pool.totalGames).toBe(3);
    const nolan = pool.heroes.find((h) => h.heroId === 'nolan');
    expect(nolan.winRate).toBeNull();
    expect(nolan.pickRate).toBe(0);

    const suyou = pool.heroes.find((h) => h.heroId === 'suyou');
    expect(suyou.manualWins).toBe(3);
    expect(suyou.totalWins).toBe(3);
    expect(suyou.winRate).toBe(1);

    const haya = pool.heroes.find((h) => h.heroId === 'hayabusa');
    expect(haya.manualGames).toBe(0);
    expect(haya.manualWins).toBe(0);
    expect(haya.winRate).toBeNull();

    const emptyPool = computePlayerHeroPool(
      basePlayer,
      [{ id: 'hs0', teamId: 't1', playerId: 'p1', heroId: 'nolan', manualGames: 0, manualWins: 0, deletedAt: null }],
      [],
      [],
    );
    expect(emptyPool.heroes[0].winRate).toBeNull();
    expect(emptyPool.heroes[0].pickRate).toBeNull();
  });

  it('uses totalGamesOverride only when larger than summed hero games (never pickRate > 1)', () => {
    const heroStats = [
      { id: 'hs1', teamId: 't1', playerId: 'p1', heroId: 'fanny', manualGames: 6, manualWins: 4, deletedAt: null },
      { id: 'hs2', teamId: 't1', playerId: 'p1', heroId: 'future-hero', manualGames: 4, manualWins: 2, deletedAt: null },
    ];

    const higherOverride = computePlayerHeroPool({ ...basePlayer, totalGamesOverride: 20 }, heroStats, [], []);
    expect(higherOverride.usedOverride).toBe(true);
    expect(higherOverride.totalGames).toBe(20);
    expect(higherOverride.summedHeroGames).toBe(10);
    expect(higherOverride.heroes.find((h) => h.heroId === 'fanny').pickRate).toBeCloseTo(0.3);
    expect(higherOverride.heroes.find((h) => h.heroId === 'future-hero').pickRate).toBeCloseTo(0.2);

    const lowerOverride = computePlayerHeroPool({ ...basePlayer, totalGamesOverride: 4 }, heroStats, [], []);
    expect(lowerOverride.usedOverride).toBe(false);
    expect(lowerOverride.totalGames).toBe(10);
    expect(lowerOverride.heroes.find((h) => h.heroId === 'fanny').pickRate).toBeCloseTo(0.6);
  });
});

describe('sortHeroPool', () => {
  it('sorts by pickRate, winRate (nulls last), and games with deterministic tie-breakers', () => {
    const entries = [
      { heroId: 'b', totalGames: 5, winRate: null, pickRate: 0.25 },
      { heroId: 'a', totalGames: 5, winRate: 0.6, pickRate: 0.25 },
      { heroId: 'c', totalGames: 10, winRate: 0.6, pickRate: 0.5 },
      { heroId: 'd', totalGames: 2, winRate: 1.0, pickRate: 0.1 },
    ];

    expect(sortHeroPool(entries, 'pickRate').map((e) => e.heroId)).toEqual(['c', 'a', 'b', 'd']);
    expect(sortHeroPool(entries, 'winRate').map((e) => e.heroId)).toEqual(['d', 'c', 'a', 'b']);
    expect(sortHeroPool(entries, 'games').map((e) => e.heroId)).toEqual(['c', 'a', 'b', 'd']);
    // Does not mutate input array
    expect(entries.map((e) => e.heroId)).toEqual(['b', 'a', 'c', 'd']);
  });
});

describe('computeTeamSummary', () => {
  it('aggregates W/L, top heroes, and scouted/opponent ban frequencies excluding tombstones', () => {
    const players = [
      { id: 'p1', teamId: 't1', deletedAt: null },
      { id: 'p2', teamId: 't1', deletedAt: '2026-01-01T00:00:00.000Z' },
    ];
    const heroStats = [
      { id: 'hs1', teamId: 't1', playerId: 'p1', heroId: 'fanny', manualGames: 2, manualWins: 2, deletedAt: null },
      { id: 'hs2', teamId: 't1', playerId: 'p2', heroId: 'ling', manualGames: 5, manualWins: 5, deletedAt: null },
    ];
    const matches = [
      {
        id: 'm1',
        teamId: 't1',
        result: 'win',
        scoutedBans: ['zhuxin', 'chip'],
        opponentBans: ['fanny', 'suyou'],
        deletedAt: null,
      },
      {
        id: 'm2',
        teamId: 't1',
        result: 'loss',
        scoutedBans: ['zhuxin', 'kalea'],
        opponentBans: ['fanny'],
        deletedAt: null,
      },
      {
        id: 'm3',
        teamId: 't1',
        result: 'win',
        scoutedBans: ['chip', 'chip'],
        opponentBans: ['ling'],
        deletedAt: '2026-01-05T00:00:00.000Z',
      },
    ];
    const matchPicks = [
      { id: 'mp1', teamId: 't1', matchId: 'm1', playerId: 'p1', heroId: 'hayabusa', deletedAt: null },
      { id: 'mp2', teamId: 't1', matchId: 'm2', playerId: 'p1', heroId: 'hayabusa', deletedAt: null },
    ];

    const summary = computeTeamSummary(players, heroStats, matches, matchPicks);
    expect(summary.matchCount).toBe(2);
    expect(summary.wins).toBe(1);
    expect(summary.losses).toBe(1);
    expect(summary.topHeroes).toEqual([
      { heroId: 'fanny', games: 2, wins: 2, winRate: 1 },
      { heroId: 'hayabusa', games: 2, wins: 1, winRate: 0.5 },
    ]);
    expect(summary.topScoutedBans).toEqual([
      { heroId: 'zhuxin', count: 2 },
      { heroId: 'chip', count: 1 },
      { heroId: 'kalea', count: 1 },
    ]);
    expect(summary.topOpponentBans).toEqual([
      { heroId: 'fanny', count: 2 },
      { heroId: 'suyou', count: 1 },
    ]);
  });
});

describe('screenshotImport adapter stub', () => {
  it('is disabled by default and throws a clear Phase 4 error', async () => {
    expect(isScreenshotImportConfigured()).toBe(false);
    await expect(parseDraftScreenshot(null)).rejects.toThrow(/Phase 4/i);
  });
});
