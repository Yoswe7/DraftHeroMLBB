import { describe, expect, it } from 'vitest';
import {
  DRAFT_STEPS,
  EVENT_MAPS,
  SERIES_FORMATS,
  createEmptyTournamentDraft,
  deriveDraftSets,
  getNextDraftStep,
  inferHeroLane,
  normalizeTournamentDraft,
  predictEnemyActions,
  setDraftSlot,
  setPickSlotLane,
} from './draftPredictor.js';

const PLAYERS = [
  { id: 'p-exp', ign: 'Sanford', lane: 'EXP', deletedAt: null },
  { id: 'p-jgl', ign: 'Kairi', lane: 'Jungle', deletedAt: null },
  { id: 'p-mid', ign: 'Sanz', lane: 'Mid', deletedAt: null },
];

const HERO_STATS = [
  { id: 's1', playerId: 'p-exp', heroId: 'yu-zhong', manualGames: 6, manualWins: 4, comfortTier: 'signature', deletedAt: null },
  { id: 's2', playerId: 'p-exp', heroId: 'benedetta', manualGames: 3, manualWins: 2, comfortTier: 'comfort', deletedAt: null },
  { id: 's3', playerId: 'p-jgl', heroId: 'hayabusa', manualGames: 8, manualWins: 6, comfortTier: 'signature', deletedAt: null },
  { id: 's4', playerId: 'p-jgl', heroId: 'ling', manualGames: 1, manualWins: 1, comfortTier: null, deletedAt: null },
  { id: 's5', playerId: 'p-mid', heroId: 'valentina', manualGames: 5, manualWins: 3, comfortTier: 'comfort', deletedAt: null },
];

describe('draftPredictor', () => {
  it('follows the exact 20-step MPL 10-ban / 10-pick order', () => {
    expect(DRAFT_STEPS).toHaveLength(20);
    expect(DRAFT_STEPS.slice(0, 6).map((s) => `${s.side}-${s.label}`)).toEqual([
      'blue-B1', 'red-B1', 'blue-B2', 'red-B2', 'blue-B3', 'red-B3',
    ]);
    expect(DRAFT_STEPS.slice(6, 12).map((s) => `${s.side}-${s.label}`)).toEqual([
      'blue-P1', 'red-P1', 'red-P2', 'blue-P2', 'blue-P3', 'red-P3',
    ]);
    expect(DRAFT_STEPS.slice(12, 16).map((s) => `${s.side}-${s.label}`)).toEqual([
      'red-B4', 'blue-B4', 'red-B5', 'blue-B5',
    ]);
    expect(DRAFT_STEPS.slice(16, 20).map((s) => `${s.side}-${s.label}`)).toEqual([
      'red-P4', 'blue-P4', 'blue-P5', 'red-P5',
    ]);
  });

  it('advances turns and returns null once all 20 slots are filled', () => {
    let draft = createEmptyTournamentDraft('red');
    expect(getNextDraftStep(draft)?.id).toBe('blue-ban-0');
    for (let i = 0; i < DRAFT_STEPS.length; i += 1) {
      const step = getNextDraftStep(draft);
      expect(step).not.toBeNull();
      draft = setDraftSlot(draft, step, `hero-${i}`);
    }
    expect(getNextDraftStep(draft)).toBeNull();
  });

  it('excludes banned/picked heroes and filters out already-filled enemy lanes', () => {
    let draft = createEmptyTournamentDraft('red');
    // Blue bans Hayabusa; Red picks Yu Zhong (EXP).
    draft = setDraftSlot(draft, DRAFT_STEPS[0], 'hayabusa');
    draft = setDraftSlot(draft, DRAFT_STEPS[7], 'yu-zhong', 'EXP');

    const { predictions, openLanes, filledLanes } = predictEnemyActions({
      draft,
      players: PLAYERS,
      heroStats: HERO_STATS,
      matches: [],
      matchPicks: [],
    });

    expect(filledLanes).toEqual(['EXP']);
    expect(openLanes).not.toContain('EXP');
    const heroIds = predictions.map((p) => p.heroId);
    expect(heroIds).not.toContain('hayabusa');
    expect(heroIds).not.toContain('yu-zhong');
    expect(heroIds).not.toContain('benedetta');
    expect(heroIds).toContain('valentina');
    expect(heroIds).toContain('ling');

    const withFlex = predictEnemyActions({
      draft,
      players: PLAYERS,
      heroStats: HERO_STATS,
      matches: [],
      matchPicks: [],
      includeFilledLanes: true,
    });
    expect(withFlex.predictions.map((p) => p.heroId)).toContain('benedetta');
  });

  it('ranks high-volume signature picks ahead of 1-game 100% WR picks', () => {
    const draft = createEmptyTournamentDraft('red');
    const { predictions } = predictEnemyActions({
      draft,
      players: [PLAYERS[1]],
      heroStats: HERO_STATS,
      matches: [],
      matchPicks: [],
    });
    expect(predictions[0].heroId).toBe('hayabusa');
    expect(predictions[1].heroId).toBe('ling');
  });

  it('boosts co-picked hero synergy from match logs when partner is already locked', () => {
    let draft = createEmptyTournamentDraft('red');
    draft = setDraftSlot(draft, DRAFT_STEPS[7], 'yu-zhong', 'EXP');
    const matches = [
      { id: 'm1', result: 'win', deletedAt: null },
      { id: 'm2', result: 'win', deletedAt: null },
    ];
    const matchPicks = [
      { id: 'mp1', matchId: 'm1', playerId: 'p-exp', heroId: 'yu-zhong', deletedAt: null },
      { id: 'mp2', matchId: 'm1', playerId: 'p-mid', heroId: 'valentina', deletedAt: null },
      { id: 'mp3', matchId: 'm2', playerId: 'p-exp', heroId: 'yu-zhong', deletedAt: null },
      { id: 'mp4', matchId: 'm2', playerId: 'p-mid', heroId: 'valentina', deletedAt: null },
    ];

    const { predictions } = predictEnemyActions({
      draft,
      players: PLAYERS,
      heroStats: HERO_STATS,
      matches,
      matchPicks,
    });
    const val = predictions.find((p) => p.heroId === 'valentina');
    expect(val?.pairedWith).toBe('yu-zhong');
    expect(val?.pairCount).toBe(2);
  });

  it('supports flex lane reassignment, side-aware sets, map/series meta, and legacy migration', () => {
    expect(EVENT_MAPS.map((m) => m.id)).toEqual([
      'healing-turtle',
      'revealing-wisp',
      'flying-clouds',
      'golden-turret',
    ]);
    expect(SERIES_FORMATS).toEqual(['BO1', 'BO3', 'BO5', 'BO7']);

    let draft = normalizeTournamentDraft({
      bannedHeroIds: ['fanny'],
      ourPickedHeroIds: ['fredrinn'],
      enemyPickedHeroIds: ['yu-zhong'],
    });
    expect(draft.eventMap).toBe('healing-turtle');
    draft = { ...draft, eventMap: 'golden-turret', seriesFormat: 'BO7', gameNumber: 2 };
    draft = setPickSlotLane(draft, 'red', 0, 'Roam');
    expect(draft.redPicks[0]).toEqual({ heroId: 'yu-zhong', lane: 'Roam' });
    expect(normalizeTournamentDraft({ tournament: draft }).eventMap).toBe('golden-turret');
    expect(deriveDraftSets(draft)).toEqual({
      bannedHeroIds: ['fanny'],
      ourPickedHeroIds: ['fredrinn'],
      enemyPickedHeroIds: ['yu-zhong'],
    });
    expect(inferHeroLane('yu-zhong', [{ player: PLAYERS[0], heroes: [{ heroId: 'yu-zhong', totalGames: 6 }] }])).toBe('EXP');
  });
});
