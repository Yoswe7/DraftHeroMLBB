import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  ArrowLeftRight,
  RotateCcw,
  Search,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react';
import { HeroAutocomplete } from '../../components/HeroAutocomplete.jsx';
import { HeroBadge } from '../../components/HeroBadge.jsx';
import { getHeroDisplay, matchesHeroQuery } from '../../data/heroes.js';
import { repo } from '../../db/repository.js';
import { db } from '../../db/schema.js';
import {
  CORE_LANES,
  DRAFT_STEPS,
  getNextDraftStep,
  getSlotHeroId,
  getSlotValue,
  getUsedHeroIds,
  inferHeroLane,
  normalizeTournamentDraft,
  predictEnemyActions,
  setDraftSlot,
  setPickSlotLane,
} from '../../domain/draftPredictor.js';
import { computePlayerHeroPool, sortHeroPool } from '../../domain/stats.js';
import { LANES } from '../../domain/types.js';

const SORT_OPTIONS = [
  { id: 'pickRate', label: 'Pick %' },
  { id: 'winRate', label: 'WR %' },
  { id: 'games', label: 'Games' },
];

const COMFORT_DOT_CLASS = {
  signature: 'bg-amber-400',
  comfort: 'bg-cyan-400',
  pocket: 'bg-slate-400',
};

const COMFORT_LABEL = {
  signature: 'Signature',
  comfort: 'Comfort',
  pocket: 'Pocket',
};

const LANE_SHORT = {
  EXP: 'EXP',
  Jungle: 'JGL',
  Mid: 'MID',
  Gold: 'GOLD',
  Roam: 'ROAM',
};

const LANE_RANK = new Map(LANES.map((lane, index) => [lane, index]));
const SUB_RANK = LANES.indexOf('Sub');

function formatPercent(rate) {
  if (rate == null || !Number.isFinite(rate)) return '—';
  return `${Math.round(rate * 100)}%`;
}

function getWinRateClass(rate) {
  if (rate == null || !Number.isFinite(rate)) return 'text-muted';
  if (rate >= 0.55) return 'text-win';
  if (rate < 0.45) return 'text-loss';
  return 'text-slate-200';
}

function sortPlayers(players) {
  return [...players].sort((a, b) => {
    const aRank = LANE_RANK.has(a.lane) ? LANE_RANK.get(a.lane) : SUB_RANK - 0.5;
    const bRank = LANE_RANK.has(b.lane) ? LANE_RANK.get(b.lane) : SUB_RANK - 0.5;
    if (aRank !== bRank) return aRank - bRank;
    const orderDiff = (a.sortOrder ?? 99) - (b.sortOrder ?? 99);
    if (orderDiff !== 0) return orderDiff;
    return (a.ign ?? '').localeCompare(b.ign ?? '');
  });
}

function findStep(side, type, index) {
  return DRAFT_STEPS.find((s) => s.side === side && s.type === type && s.index === index) ?? null;
}

function getStepRoleLabel(step, enemySide) {
  if (!step) return 'Draft complete';
  const team = step.side === enemySide ? 'ENEMY' : 'US';
  return `${step.side.toUpperCase()} ${step.label} · ${team} ${step.type.toUpperCase()}`;
}

function DraftHeroRow({ entry, status, onBan, onOurs, onEnemy }) {
  const hero = getHeroDisplay(entry.heroId);
  const isBanned = status === 'ban';
  const isOurs = status === 'ours';
  const isEnemy = status === 'enemy';
  const isDimmed = isBanned || isOurs;
  const comfortDot = entry.comfortTier ? COMFORT_DOT_CLASS[entry.comfortTier] : null;
  const comfortLabel = entry.comfortTier ? COMFORT_LABEL[entry.comfortTier] : null;

  const rowClass = isEnemy
    ? 'border-amber-400/80 bg-amber-500/15'
    : isBanned
      ? 'border-rose-500/40 bg-rose-950/25 opacity-60'
      : isOurs
        ? 'border-cyan-500/40 bg-cyan-950/25 opacity-60'
        : 'border-border-subtle bg-surface-raised/60';

  const nameClass = isEnemy
    ? 'text-amber-200 font-semibold'
    : isBanned
      ? 'line-through text-rose-200/80'
      : isOurs
        ? 'line-through text-cyan-200/80'
        : 'text-slate-100';

  return (
    <li className={`rounded-lg border p-2 transition-colors ${rowClass}`}>
      <div className="flex items-center gap-2">
        <HeroBadge heroId={entry.heroId} size="sm" dimmed={isDimmed} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className={`truncate text-sm font-medium ${nameClass}`}>{hero.name}</span>
            {comfortDot ? (
              <span
                title={`${comfortLabel} pick`}
                aria-label={comfortLabel}
                className={`h-2 w-2 shrink-0 rounded-full ${comfortDot}`}
              />
            ) : null}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs tabular-nums">
            <span className="text-slate-200">
              <span className="text-muted">P </span>
              {formatPercent(entry.pickRate)}
            </span>
            <span className={getWinRateClass(entry.winRate)}>
              <span className="text-muted">W </span>
              {formatPercent(entry.winRate)}
            </span>
            <span className="text-muted">
              ({entry.totalWins}/{entry.totalGames})
            </span>
          </div>
        </div>
      </div>

      <div className="mt-2 grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={() => onBan(entry.heroId)}
          aria-pressed={isBanned}
          aria-label={`Ban ${hero.name}`}
          className={`min-h-[40px] rounded-md border px-2 text-xs font-semibold tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
            isBanned
              ? 'border-rose-400/80 bg-rose-500/25 text-rose-100'
              : 'border-border-subtle bg-surface text-muted hover:border-rose-400/50 hover:text-rose-200'
          }`}
        >
          BAN
        </button>
        <button
          type="button"
          onClick={() => onOurs(entry.heroId)}
          aria-pressed={isOurs}
          aria-label={`Our pick ${hero.name}`}
          className={`min-h-[40px] rounded-md border px-2 text-xs font-semibold tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
            isOurs
              ? 'border-cyan-400/80 bg-cyan-500/25 text-cyan-100'
              : 'border-border-subtle bg-surface text-muted hover:border-cyan-400/50 hover:text-cyan-200'
          }`}
        >
          OURS
        </button>
        <button
          type="button"
          onClick={() => onEnemy(entry.heroId)}
          aria-pressed={isEnemy}
          aria-label={`Enemy pick ${hero.name}`}
          className={`min-h-[40px] rounded-md border px-2 text-xs font-semibold tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
            isEnemy
              ? 'border-amber-400 bg-amber-500/30 text-amber-100'
              : 'border-border-subtle bg-surface text-muted hover:border-amber-400/50 hover:text-amber-200'
          }`}
        >
          ENEMY
        </button>
      </div>
    </li>
  );
}

function SideDraftColumn({
  side,
  draft,
  isEnemy,
  enemyTeamName,
  activeStepId,
  onSelectStep,
  onClearSlot,
  onChangePickLane,
  playerPools,
}) {
  const bans = side === 'blue' ? draft.blueBans : draft.redBans;
  const picks = side === 'blue' ? draft.bluePicks : draft.redPicks;
  const sideLabel = side === 'blue' ? 'BLUE SIDE' : 'RED SIDE';
  const accentBorder = side === 'blue' ? 'border-cyan-500/40' : 'border-rose-500/40';
  const headerColor = side === 'blue' ? 'text-cyan-300' : 'text-rose-300';
  const activeRing = isEnemy
    ? 'border-amber-400 bg-amber-500/15 ring-2 ring-amber-400/40'
    : 'border-cyan-400 bg-cyan-500/15 ring-2 ring-cyan-400/40';

  return (
    <section
      aria-label={`${sideLabel} ${isEnemy ? 'Enemy' : 'Us'}`}
      className={`rounded-xl border ${accentBorder} bg-surface p-3`}
    >
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`text-xs font-bold tracking-wider ${headerColor}`}>{sideLabel}</span>
          <span
            className={`truncate rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
              isEnemy
                ? 'border border-amber-400/50 bg-amber-500/15 text-amber-200'
                : 'border border-cyan-400/50 bg-cyan-500/15 text-cyan-200'
            }`}
          >
            {isEnemy ? `ENEMY · ${enemyTeamName}` : 'US'}
          </span>
        </div>
      </div>

      <div className="mb-3">
        <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
          Bans (B1–B5)
        </div>
        <div className="grid grid-cols-5 gap-1.5">
          {bans.map((heroId, idx) => {
            const step = findStep(side, 'ban', idx);
            const isSelected = step?.id === activeStepId;
            const hero = heroId ? getHeroDisplay(heroId) : null;
            return (
              <button
                key={step.id}
                type="button"
                onClick={() => onSelectStep(step)}
                title={hero ? `B${idx + 1}: ${hero.name} (click to edit)` : `B${idx + 1}: empty ban`}
                aria-label={`${side} ban ${idx + 1}${hero ? ` ${hero.name}` : ' empty'}`}
                className={`flex min-h-[52px] flex-col items-center justify-center rounded-lg border px-1 py-1 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  isSelected
                    ? activeRing
                    : hero
                      ? 'border-rose-500/40 bg-rose-950/25 hover:border-rose-400/70'
                      : 'border-dashed border-border-subtle bg-surface-raised/40 hover:border-accent/50'
                }`}
              >
                {hero ? (
                  <>
                    <HeroBadge heroId={hero.id} size="sm" dimmed />
                    <span className="mt-0.5 w-full truncate text-[10px] font-medium text-rose-200/80 line-through">
                      {hero.name}
                    </span>
                  </>
                ) : (
                  <span className="text-[11px] font-semibold text-muted">B{idx + 1}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
          Picks (P1–P5)
        </div>
        {picks.map((slot, idx) => {
          const step = findStep(side, 'pick', idx);
          const isSelected = step?.id === activeStepId;
          const heroId = getSlotHeroId(slot);
          const hero = heroId ? getHeroDisplay(heroId) : null;
          const resolvedLane = heroId ? (slot?.lane || inferHeroLane(heroId, playerPools) || '') : '';

          return (
            <div
              key={step.id}
              className={`flex min-h-[46px] items-center gap-2 rounded-lg border px-2 py-1.5 transition-colors ${
                isSelected
                  ? activeRing
                  : hero
                    ? isEnemy
                      ? 'border-amber-400/50 bg-amber-500/10'
                      : 'border-cyan-500/40 bg-cyan-500/10'
                    : 'border-dashed border-border-subtle bg-surface-raised/35'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectStep(step)}
                className="flex min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <span className="w-6 shrink-0 text-[11px] font-bold text-muted tabular-nums">
                  P{idx + 1}
                </span>
                {hero ? (
                  <>
                    <HeroBadge heroId={hero.id} size="sm" />
                    <span className="truncate text-sm font-semibold text-slate-100">
                      {hero.name}
                    </span>
                  </>
                ) : (
                  <span className={`text-xs font-medium ${isSelected ? 'text-slate-100' : 'text-muted'}`}>
                    {isSelected ? 'Picking now — select hero below' : 'Empty pick slot'}
                  </span>
                )}
              </button>

              {hero && isEnemy ? (
                <select
                  aria-label={`Lane for enemy pick ${hero.name}`}
                  value={resolvedLane}
                  onChange={(e) => onChangePickLane(side, idx, e.target.value)}
                  className="min-h-[32px] shrink-0 rounded border border-border-subtle bg-canvas px-1.5 text-[11px] font-semibold text-amber-200 focus-visible:border-accent focus-visible:outline-none"
                >
                  <option value="">Flex</option>
                  {CORE_LANES.map((lane) => (
                    <option key={lane} value={lane}>
                      {LANE_SHORT[lane]}
                    </option>
                  ))}
                </select>
              ) : null}

              {hero ? (
                <button
                  type="button"
                  onClick={() => onClearSlot(step)}
                  aria-label={`Clear ${hero.name} from ${side} P${idx + 1}`}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted hover:bg-surface-raised hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function LiveDraftPage({ teamId, onBack }) {
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState('pickRate');
  const [selectedStepId, setSelectedStepId] = useState(null);
  const [includeFilledLanes, setIncludeFilledLanes] = useState(false);
  const [history, setHistory] = useState([]);
  const [actionError, setActionError] = useState('');

  const data = useLiveQuery(async () => {
    if (!teamId) return null;
    const [team, players, heroStats, matches, matchPicks, draftState] = await Promise.all([
      db.teams.get(teamId),
      db.players.where('teamId').equals(teamId).toArray(),
      db.hero_stats.where('teamId').equals(teamId).toArray(),
      db.matches.where('teamId').equals(teamId).toArray(),
      db.match_picks.where('teamId').equals(teamId).toArray(),
      db.draft_state.get(teamId),
    ]);
    return { team, players, heroStats, matches, matchPicks, draftState };
  }, [teamId]);

  const draft = useMemo(
    () => normalizeTournamentDraft(data?.draftState),
    [data?.draftState],
  );

  const nextStep = useMemo(() => getNextDraftStep(draft), [draft]);
  const activeStep = useMemo(() => {
    if (selectedStepId) {
      return DRAFT_STEPS.find((s) => s.id === selectedStepId) ?? nextStep;
    }
    return nextStep;
  }, [selectedStepId, nextStep]);

  const usedHeroIds = useMemo(() => getUsedHeroIds(draft), [draft]);

  const playerBoards = useMemo(() => {
    if (!data) return [];
    const trimmed = query.trim();
    const activePlayers = sortPlayers(data.players.filter((p) => p.deletedAt == null));
    const boards = [];
    for (const player of activePlayers) {
      const pool = computePlayerHeroPool(player, data.heroStats, data.matches, data.matchPicks);
      if (player.lane === 'Sub' && pool.heroes.length === 0) continue;
      const sorted = sortHeroPool(pool.heroes, sortBy);
      const visible = trimmed
        ? sorted.filter((entry) => matchesHeroQuery(entry.heroId, trimmed))
        : sorted;
      boards.push({
        player,
        totalPoolGames: pool.totalGames,
        totalHeroCount: sorted.length,
        heroes: visible,
        allHeroes: sorted,
      });
    }
    return boards;
  }, [data, query, sortBy]);

  const poolForInference = useMemo(
    () => playerBoards.map((b) => ({ player: b.player, heroes: b.allHeroes })),
    [playerBoards],
  );

  const isEnemyTurn = activeStep ? activeStep.side === draft.enemySide : true;
  const insightMode = !activeStep
    ? 'pick'
    : activeStep.type === 'ban'
      ? 'ban'
      : isEnemyTurn
        ? 'pick'
        : 'ban';

  const insights = useMemo(() => {
    if (!data) return { predictions: [], openLanes: CORE_LANES, filledLanes: [] };
    return predictEnemyActions({
      draft,
      players: data.players,
      heroStats: data.heroStats,
      matches: data.matches,
      matchPicks: data.matchPicks,
      mode: insightMode,
      includeFilledLanes,
      limit: 6,
    });
  }, [data, draft, insightMode, includeFilledLanes]);

  const draftSets = useMemo(() => {
    const state = data?.draftState;
    return {
      banned: new Set(state?.bannedHeroIds ?? []),
      ours: new Set(state?.ourPickedHeroIds ?? []),
      enemy: new Set(state?.enemyPickedHeroIds ?? []),
    };
  }, [data?.draftState]);

  const commitDraft = async (nextDraft, pushHistory = true) => {
    setActionError('');
    try {
      if (pushHistory) {
        setHistory((prev) => [...prev.slice(-19), draft]);
      }
      await repo.saveTournamentDraft(teamId, nextDraft);
    } catch (err) {
      setActionError(err?.message || 'Could not update draft state.');
    }
  };

  const handleAssignHero = (step, heroId) => {
    if (!step) return;
    const isEnemyPick = step.type === 'pick' && step.side === draft.enemySide;
    const lane = isEnemyPick ? inferHeroLane(heroId, poolForInference) : null;
    const next = setDraftSlot(draft, step, heroId, lane);
    commitDraft(next);
    setSelectedStepId(null);
  };

  const handleClearSlot = (step) => {
    if (!step) return;
    const next = setDraftSlot(draft, step, null);
    commitDraft(next);
    setSelectedStepId(step.id);
  };

  const handleSwapSide = () => {
    const next = {
      ...draft,
      enemySide: draft.enemySide === 'red' ? 'blue' : 'red',
    };
    commitDraft(next);
  };

  const handleUndo = async () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((list) => list.slice(0, -1));
    await commitDraft(prev, false);
    setSelectedStepId(null);
  };

  const handleReset = async () => {
    setActionError('');
    try {
      setHistory([]);
      setSelectedStepId(null);
      await repo.resetDraftState(teamId, draft.enemySide);
    } catch (err) {
      setActionError(err?.message || 'Could not reset draft.');
    }
  };

  const handleChangePickLane = (side, index, lane) => {
    const next = setPickSlotLane(draft, side, index, lane || null);
    commitDraft(next);
  };

  const quickToggleToBoard = (heroId, targetKind) => {
    const ourSide = draft.enemySide === 'red' ? 'blue' : 'red';
    const currentStatus = draftSets.banned.has(heroId)
      ? 'ban'
      : draftSets.ours.has(heroId)
        ? 'ours'
        : draftSets.enemy.has(heroId)
          ? 'enemy'
          : null;

    if (currentStatus === targetKind) {
      // Remove from whichever slot holds it.
      const holder = DRAFT_STEPS.find((s) => getSlotHeroId(getSlotValue(draft, s)) === heroId);
      if (holder) handleClearSlot(holder);
      return;
    }

    let targetStep = null;
    if (targetKind === 'ban') {
      targetStep =
        (activeStep?.type === 'ban' && !getSlotHeroId(getSlotValue(draft, activeStep)) ? activeStep : null) ||
        DRAFT_STEPS.find((s) => s.type === 'ban' && !getSlotHeroId(getSlotValue(draft, s)));
    } else if (targetKind === 'ours') {
      targetStep =
        (activeStep?.type === 'pick' && activeStep.side === ourSide && !getSlotHeroId(getSlotValue(draft, activeStep))
          ? activeStep
          : null) ||
        DRAFT_STEPS.find((s) => s.type === 'pick' && s.side === ourSide && !getSlotHeroId(getSlotValue(draft, s)));
    } else {
      targetStep =
        (activeStep?.type === 'pick' && activeStep.side === draft.enemySide && !getSlotHeroId(getSlotValue(draft, activeStep))
          ? activeStep
          : null) ||
        DRAFT_STEPS.find(
          (s) => s.type === 'pick' && s.side === draft.enemySide && !getSlotHeroId(getSlotValue(draft, s)),
        );
    }

    if (!targetStep) {
      setActionError(`No empty ${targetKind === 'ban' ? 'ban' : 'pick'} slot left. Clear a slot above first.`);
      return;
    }
    handleAssignHero(targetStep, heroId);
  };

  if (data === undefined) {
    return (
      <div className="min-h-screen bg-canvas px-4 py-6 pt-safe pb-safe text-sm text-muted">
        Loading draft board...
      </div>
    );
  }

  if (!data?.team || data.team.deletedAt != null) {
    return (
      <div className="mx-auto max-w-lg px-4 py-12 pt-safe pb-safe">
        <div className="rounded-xl border border-border-subtle bg-surface p-6 text-center">
          <h1 className="text-lg font-semibold text-slate-100">Team not found</h1>
          <p className="mt-1.5 text-sm text-muted">
            This team may have been deleted or is no longer available locally.
          </p>
          <button
            type="button"
            onClick={onBack}
            className="mt-4 inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-border-subtle bg-surface-raised px-4 text-sm font-medium text-slate-100 hover:border-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back
          </button>
        </div>
      </div>
    );
  }

  const hasAnyMark = usedHeroIds.size > 0;
  const hasQuery = query.trim().length > 0;
  const activeValue = activeStep ? getSlotHeroId(getSlotValue(draft, activeStep)) : null;

  const insightTitle = !activeStep
    ? 'Draft Complete — Remaining Unpicked Pool'
    : activeStep.type === 'pick' && isEnemyTurn
      ? 'Likely Next Enemy Picks'
      : activeStep.type === 'ban' && !isEnemyTurn
        ? 'Suggested Bans (Top Enemy Threats)'
        : activeStep.type === 'pick' && !isEnemyTurn
          ? 'Deny Picks (High-Priority Enemy Heroes)'
          : 'Enemy Open-Pool Threats';

  return (
    <div className="min-h-screen bg-canvas pb-10 pb-safe">
      <header className="sticky top-0 z-20 border-b border-border-subtle bg-canvas/95 pt-safe backdrop-blur-sm">
        <div className="mx-auto max-w-[1600px] px-3 py-2 sm:px-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back"
              className="inline-flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-surface px-2.5 text-sm font-medium text-slate-200 transition-colors hover:border-accent/60 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span className="ml-1.5 hidden sm:inline">Back</span>
            </button>

            <div className="flex min-w-0 flex-1 items-center gap-2">
              <h1 className="truncate text-base font-bold tracking-tight text-slate-50 sm:text-lg">
                {data.team.name}
              </h1>
              <span
                className={`hidden shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-bold tracking-wide sm:inline-flex ${
                  !activeStep
                    ? 'border-win/50 bg-win/15 text-win'
                    : isEnemyTurn
                      ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                      : 'border-cyan-400/60 bg-cyan-500/15 text-cyan-200'
                }`}
              >
                {getStepRoleLabel(activeStep, draft.enemySide)}
              </span>
            </div>

            <button
              type="button"
              onClick={handleSwapSide}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-2.5 text-xs font-semibold text-slate-200 hover:border-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              title="Swap Blue and Red side"
            >
              <ArrowLeftRight className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              <span className="hidden sm:inline">Swap Side</span>
            </button>

            <button
              type="button"
              onClick={handleUndo}
              disabled={history.length === 0}
              aria-label="Undo last draft action"
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-lg border border-border-subtle bg-surface px-2.5 text-xs font-semibold text-slate-200 hover:border-accent/60 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Undo</span>
            </button>

            <button
              type="button"
              onClick={handleReset}
              disabled={!hasAnyMark}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-2.5 text-xs font-semibold text-slate-200 hover:border-rose-400/60 hover:text-rose-200 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset
            </button>
          </div>
          <div className="mt-1.5 sm:hidden">
            <span
              className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-bold tracking-wide ${
                !activeStep
                  ? 'border-win/50 bg-win/15 text-win'
                  : isEnemyTurn
                    ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                    : 'border-cyan-400/60 bg-cyan-500/15 text-cyan-200'
              }`}
            >
              {getStepRoleLabel(activeStep, draft.enemySide)}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1600px] space-y-4 px-3 pt-3 sm:px-4">
        {actionError ? (
          <div
            role="alert"
            className="rounded-lg border border-loss/50 bg-loss/10 px-3 py-2 text-xs text-rose-200"
          >
            {actionError}
          </div>
        ) : null}

        {/* Tournament Draft Board */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <SideDraftColumn
            side="blue"
            draft={draft}
            isEnemy={draft.enemySide === 'blue'}
            enemyTeamName={data.team.tag || data.team.name}
            activeStepId={activeStep?.id ?? null}
            onSelectStep={(step) => setSelectedStepId(step.id)}
            onClearSlot={handleClearSlot}
            onChangePickLane={handleChangePickLane}
            playerPools={poolForInference}
          />
          <SideDraftColumn
            side="red"
            draft={draft}
            isEnemy={draft.enemySide === 'red'}
            enemyTeamName={data.team.tag || data.team.name}
            activeStepId={activeStep?.id ?? null}
            onSelectStep={(step) => setSelectedStepId(step.id)}
            onClearSlot={handleClearSlot}
            onChangePickLane={handleChangePickLane}
            playerPools={poolForInference}
          />
        </div>

        {/* Active Slot Input Bar */}
        {activeStep ? (
          <section className="rounded-xl border border-border-subtle bg-surface p-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="flex shrink-0 items-center gap-2 text-xs">
                <span className="font-bold text-slate-100">
                  {getStepRoleLabel(activeStep, draft.enemySide)}
                </span>
                {selectedStepId && nextStep && selectedStepId !== nextStep.id ? (
                  <button
                    type="button"
                    onClick={() => setSelectedStepId(null)}
                    className="rounded border border-border-subtle bg-surface-raised px-2 py-0.5 text-[11px] font-medium text-accent hover:border-accent/60"
                  >
                    Back to {nextStep.side.toUpperCase()} {nextStep.label}
                  </button>
                ) : null}
              </div>

              <div className="flex-1">
                <HeroAutocomplete
                  aria-label={`Select hero for ${getStepRoleLabel(activeStep, draft.enemySide)}`}
                  placeholder="Input hero for this turn (yz, haya, bene...)"
                  excludedIds={[...usedHeroIds]}
                  onSelect={(hero) => handleAssignHero(activeStep, hero.id)}
                />
              </div>

              {activeValue ? (
                <button
                  type="button"
                  onClick={() => handleClearSlot(activeStep)}
                  className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1 rounded-lg border border-border-subtle bg-surface-raised px-3 text-xs font-semibold text-rose-200 hover:border-rose-400/60"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Clear slot
                </button>
              ) : null}
            </div>
          </section>
        ) : null}

        {/* Enemy Next-Pick / Threat Insights */}
        <section className="rounded-xl border border-accent/35 bg-surface p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              <h2 className="text-sm font-bold text-slate-50">{insightTitle}</h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-[11px] text-muted">Open lanes:</span>
                {CORE_LANES.map((lane) => {
                  const open = insights.openLanes.includes(lane);
                  return (
                    <span
                      key={lane}
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                        open
                          ? 'border border-accent/40 bg-accent/15 text-accent'
                          : 'border border-border-subtle bg-surface-raised text-muted line-through opacity-55'
                      }`}
                    >
                      {LANE_SHORT[lane]}
                    </span>
                  );
                })}
              </div>

              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted">
                <input
                  type="checkbox"
                  checked={includeFilledLanes}
                  onChange={(e) => setIncludeFilledLanes(e.target.checked)}
                  className="h-4 w-4 rounded border-border-subtle bg-canvas accent-cyan-400"
                />
                Include filled lanes
              </label>
            </div>
          </div>

          {insights.predictions.length === 0 ? (
            <p className="mt-3 rounded-lg border border-dashed border-border-subtle px-3 py-4 text-center text-xs text-muted">
              No open scouting predictions left. Add hero stats on the Roster tab or toggle
              &ldquo;Include filled lanes&rdquo; to inspect flex options.
            </p>
          ) : (
            <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {insights.predictions.map((item, idx) => {
                const hero = getHeroDisplay(item.heroId);
                const pairedHero = item.pairedWith ? getHeroDisplay(item.pairedWith) : null;
                return (
                  <li
                    key={item.heroId}
                    className="flex items-center gap-2.5 rounded-lg border border-border-subtle bg-surface-raised/70 p-2.5"
                  >
                    <span className="w-5 shrink-0 text-xs font-bold text-accent tabular-nums">
                      #{idx + 1}
                    </span>
                    <HeroBadge heroId={item.heroId} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-slate-100">
                          {hero.name}
                        </span>
                        {item.comfortTier ? (
                          <span
                            title={`${COMFORT_LABEL[item.comfortTier]} pick`}
                            className={`h-2 w-2 shrink-0 rounded-full ${COMFORT_DOT_CLASS[item.comfortTier]}`}
                          />
                        ) : null}
                      </div>
                      <div className="truncate text-[11px] text-muted">
                        {item.playerIgn} · {LANE_SHORT[item.lane] ?? item.lane}
                        {!item.isLaneOpen ? ' (lane filled)' : ''}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs tabular-nums">
                        <span className="text-slate-200">P {formatPercent(item.pickRate)}</span>
                        <span className={getWinRateClass(item.winRate)}>
                          W {formatPercent(item.winRate)} ({item.totalWins}/{item.totalGames})
                        </span>
                      </div>
                      {pairedHero ? (
                        <div className="mt-0.5 text-[11px] text-amber-300/90">
                          Pairs w/ {pairedHero.name} ({item.pairCount}x)
                        </div>
                      ) : null}
                    </div>
                    {activeStep ? (
                      <button
                        type="button"
                        onClick={() => handleAssignHero(activeStep, item.heroId)}
                        className={`min-h-[40px] shrink-0 rounded-lg border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                          activeStep.type === 'ban'
                            ? 'border-rose-400/70 bg-rose-500/20 text-rose-100 hover:bg-rose-500/30'
                            : isEnemyTurn
                              ? 'border-amber-400/80 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30'
                              : 'border-cyan-400/70 bg-cyan-500/20 text-cyan-100 hover:bg-cyan-500/30'
                        }`}
                      >
                        {activeStep.type === 'ban' ? 'Ban' : 'Lock'}
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Full Enemy Hero Pool Reference */}
        <section className="space-y-3 pt-1">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <h2 className="shrink-0 text-sm font-bold text-slate-200">Enemy Hero Pool Reference</h2>
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && query) setQuery('');
                }}
                placeholder="Search hero across all players (yz, bene, haya...)"
                aria-label="Search hero across all players"
                className="min-h-[40px] w-full rounded-lg border border-border-subtle bg-surface py-1.5 pr-10 pl-9 text-sm text-slate-100 placeholder:text-muted/80 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear hero search"
                  className="absolute top-1/2 right-0 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-md text-muted hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            <div
              className="grid shrink-0 grid-cols-3 rounded-lg border border-border-subtle bg-surface p-0.5"
              role="group"
              aria-label="Sort hero pools"
            >
              {SORT_OPTIONS.map((option) => {
                const active = sortBy === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setSortBy(option.id)}
                    aria-pressed={active}
                    className={`min-h-[40px] rounded-md px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      active ? 'bg-accent/20 text-accent' : 'text-muted hover:text-slate-100'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          {playerBoards.length === 0 ? (
            <div className="rounded-xl border border-border-subtle bg-surface p-6 text-center">
              <p className="text-sm font-medium text-slate-200">No players on this roster yet.</p>
              <p className="mt-1 text-xs text-muted">
                Go back to the Roster tab to add players and hero stats before drafting.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
              {playerBoards.map(({ player, totalPoolGames, totalHeroCount, heroes }) => (
                <section
                  key={player.id}
                  aria-label={`${player.ign} (${player.lane})`}
                  className="flex min-w-0 flex-col rounded-xl border border-border-subtle bg-surface p-2.5"
                >
                  <div className="mb-2 flex items-center justify-between gap-2 border-b border-border-subtle pb-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="shrink-0 rounded border border-border-subtle bg-surface-raised px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-accent uppercase">
                        {player.lane}
                      </span>
                      <h3 className="truncate text-sm font-bold text-slate-100" title={player.ign}>
                        {player.ign}
                      </h3>
                    </div>
                    <div className="shrink-0 text-right text-[11px] text-muted tabular-nums">
                      <span>
                        {hasQuery ? `${heroes.length}/${totalHeroCount}` : `${totalHeroCount}`}h
                      </span>
                      <span className="mx-1 text-border-subtle">·</span>
                      <span>{totalPoolGames}g</span>
                    </div>
                  </div>

                  {heroes.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-border-subtle px-2 py-4 text-center text-xs text-muted">
                      {hasQuery ? `No match for "${query.trim()}".` : 'No hero stats logged yet.'}
                    </p>
                  ) : (
                    <ul className="flex flex-col gap-1.5">
                      {heroes.map((entry) => {
                        const status = draftSets.banned.has(entry.heroId)
                          ? 'ban'
                          : draftSets.ours.has(entry.heroId)
                            ? 'ours'
                            : draftSets.enemy.has(entry.heroId)
                              ? 'enemy'
                              : null;
                        return (
                          <DraftHeroRow
                            key={entry.heroId}
                            entry={entry}
                            status={status}
                            onBan={(id) => quickToggleToBoard(id, 'ban')}
                            onOurs={(id) => quickToggleToBoard(id, 'ours')}
                            onEnemy={(id) => quickToggleToBoard(id, 'enemy')}
                          />
                        );
                      })}
                    </ul>
                  )}
                </section>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

export default LiveDraftPage;
