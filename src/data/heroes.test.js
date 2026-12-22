import { describe, expect, it } from 'vitest';
import {
  HERO_LANES,
  HERO_ROSTER_META,
  HEROES,
  getHeroById,
  getHeroDisplay,
  matchesHeroQuery,
  searchHeroes,
} from './heroes.js';

describe('heroes roster', () => {
  it('ships 125+ unique MLBB heroes with valid metadata and kebab-case ids', () => {
    expect(HERO_ROSTER_META.patch).toBeTruthy();
    expect(HERO_ROSTER_META.updatedAt).toBeTruthy();
    expect(HERO_LANES).toEqual(['EXP', 'Jungle', 'Mid', 'Gold', 'Roam']);
    expect(HEROES.length).toBeGreaterThanOrEqual(125);

    const ids = new Set();
    for (const hero of HEROES) {
      expect(hero.id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(ids.has(hero.id)).toBe(false);
      ids.add(hero.id);
      expect(hero.name.trim().length).toBeGreaterThan(0);
      expect(hero.roles.length).toBeGreaterThan(0);
      expect(hero.lanes.length).toBeGreaterThan(0);
      expect(hero.short.length).toBe(2);
    }

    for (const recentId of ['suyou', 'zhuxin', 'chip', 'lukas', 'kalea', 'nolan', 'cici', 'arlott', 'novaria', 'ixia', 'joy']) {
      expect(getHeroById(recentId)).not.toBeNull();
    }
  });

  it('looks up known heroes and returns null for unknown IDs', () => {
    expect(getHeroById('fanny')?.name).toBe('Fanny');
    expect(getHeroById('YU-ZHONG')?.name).toBe('Yu Zhong');
    expect(getHeroById('non-existent-hero')).toBeNull();
    expect(getHeroById('')).toBeNull();
    expect(getHeroById(null)).toBeNull();
  });

  it('provides a safe Title Case fallback for unknown future-patch hero IDs', () => {
    expect(getHeroDisplay('new-patch-hero')).toEqual({
      id: 'new-patch-hero',
      name: 'New Patch Hero',
      roles: ['Unknown'],
      lanes: [],
      short: 'NP',
      aliases: [],
      isUnknown: true,
    });
    expect(getHeroDisplay('zephyr')).toMatchObject({
      id: 'zephyr',
      name: 'Zephyr',
      short: 'ZE',
      roles: ['Unknown'],
      isUnknown: true,
    });
    expect(getHeroDisplay('fanny')).toMatchObject({
      id: 'fanny',
      name: 'Fanny',
      isUnknown: false,
    });
    expect(getHeroDisplay(undefined)).toMatchObject({
      name: 'Unknown Hero',
      isUnknown: true,
    });
  });

  it('ranks shorthand draft aliases and prefixes accurately', () => {
    expect(searchHeroes('yz')[0]?.id).toBe('yu-zhong');
    expect(searchHeroes('bene')[0]?.id).toBe('benedetta');
    expect(searchHeroes('haya')[0]?.id).toBe('hayabusa');
    expect(searchHeroes('fan')[0]?.id).toBe('fanny');
    expect(searchHeroes('lance')[0]?.id).toBe('lancelot');
    expect(searchHeroes('kag')[0]?.id).toBe('kagura');
    expect(searchHeroes('phov')[0]?.id).toBe('phoveus');
    expect(searchHeroes('math')[0]?.id).toBe('mathilda');
    expect(searchHeroes('bea')[0]?.id).toBe('beatrix');
    expect(searchHeroes('tig')[0]?.id).toBe('tigreal');
    expect(searchHeroes('khu')[0]?.id).toBe('khufra');
    expect(searchHeroes('yss')[0]?.id).toBe('yi-sun-shin');
    expect(searchHeroes('xb')[0]?.id).toBe('x-borg');
    expect(searchHeroes('arl')[0]?.id).toBe('arlott');
    expect(searchHeroes('fred')[0]?.id).toBe('fredrinn');
    expect(searchHeroes('lapu')[0]?.id).toBe('lapu-lapu');
    expect(searchHeroes('claud')[0]?.id).toBe('claude');

    expect(searchHeroes('', 5)).toHaveLength(5);
    expect(searchHeroes('fanny', 0)).toEqual([]);
  });

  it('matches hero objects, IDs, unknown IDs, aliases, roles, and lanes', () => {
    expect(matchesHeroQuery('yu-zhong', 'yz')).toBe(true);
    expect(matchesHeroQuery(getHeroById('fanny'), 'assassin')).toBe(true);
    expect(matchesHeroQuery('future-hero-x', 'future')).toBe(true);
    expect(matchesHeroQuery('fanny', '')).toBe(true);
    expect(matchesHeroQuery('fanny', 'marksman')).toBe(false);
  });
});
