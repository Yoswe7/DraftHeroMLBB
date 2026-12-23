import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Compass,
  Pause,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  Timer,
  Undo2,
  X,
} from 'lucide-react';
import { HeroBadge } from '../../components/HeroBadge.jsx';
import { HEROES, getHeroDisplay, matchesHeroQuery } from '../../data/heroes.js';
import { repo } from '../../db/repository.js';
import { db } from '../../db/schema.js';
import {
  BLUE_PICK_NUMBERS,
  CORE_LANES,
  DRAFT_STEPS,
  EVENT_MAPS,
  RED_PICK_NUMBERS,
  SERIES_FORMATS,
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

const LANE_FILTERS = ['All', 'Roam', 'EXP', 'Mid', 'Jungle', 'Gold'];

const SORT_OPTIONS = [
  { id: 'pickRate', label: 'Pick %' },
  { id: 'winRate', label: 'WR %' },
  { id: 'games', label: 'Games' },
];

const SUGGESTION_TABS = [
  { id: 'pool', label: 'Pool' },
  { id: 'flex', label: 'Flex' },
  { id: 'synergy', label: 'Synergy' },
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

const LANE_BADGE_CLASS = {
  EXP: 'border-orange-400/45 bg-orange-500/15 text-orange-200',
  Jungle: 'border-violet-400/45 bg-violet-500/15 text-violet-200',
  Mid: 'border-indigo-400/45 bg-indigo-500/15 text-indigo-200',
  Gold: 'border-amber-400/45 bg-amber-500/15 text-amber-200',
  Roam: 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200',
  Sub: 'border-border-subtle bg-surface-raised text-muted',
};

const LANE_TAB_ACTIVE_CLASS = {
  All: 'border-accent text-accent',
  Roam: 'border-emerald-400 text-emerald-300',
  EXP: 'border-orange-400 text-orange-300',
  Mid: 'border-indigo-400 text-indigo-300',
  Jungle: 'border-violet-400 text-violet-300',
  Gold: 'border-amber-400 text-amber-300',
};

const MAP_COLOR_CLASS = {
  'healing-turtle': {
    badge: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200',
    accent: 'text-emerald-300',
  },
  'revealing-wisp': {
    badge: 'border-violet-400/50 bg-violet-500/15 text-violet-200',
    accent: 'text-violet-300',
  },
  'flying-clouds': {
    badge: 'border-sky-400/50 bg-sky-500/15 text-sky-200',
    accent: 'text-sky-300',
  },
  'golden-turret': {
    badge: 'border-amber-400/50 bg-amber-500/15 text-amber-200',
    accent: 'text-amber-300',
  },
};

const ROLE_RING_CLASS = {
  Tank: 'border-sky-400/70 bg-sky-500/15 text-sky-100',
  Fighter: 'border-orange-400/70 bg-orange-500/15 text-orange-100',
  Assassin: 'border-violet-400/70 bg-violet-500/15 text-violet-100',
  Mage: 'border-indigo-400/70 bg-indigo-500/15 text-indigo-100',
  Marksman: 'border-amber-400/70 bg-amber-500/15 text-amber-100',
  Support: 'border-emerald-400/70 bg-emerald-500/15 text-emerald-100',
  Unknown: 'border-slate-500/60 bg-slate-700/30 text-slate-200',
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

function getShortTurnLabel(step, enemySide) {
  if (!step) return 'Complete';
  const sideLabel = step.side === enemySide ? 'Enemy' : 'Ally';
  return `${sideLabel} P${step.phase} ${step.type}s`;
}

function BanCircle({ side, index, heroId, isActive, onClick }) {
  const hero = heroId ? getHeroDisplay(heroId) : null;
  const sideRing =
    side === 'blue'
      ? isActive
        ? 'border-blue-400 bg-blue-500/20 ring-2 ring-blue-400/45 animate-turn-beacon'
        : 'border-blue-500/45 bg-blue-950/35 hover:border-blue-400/80'
      : isActive
        ? 'border-red-400 bg-red-500/20 ring-2 ring-red-400/45 animate-turn-beacon'
        : 'border-red-500/45 bg-red-950/35 hover:border-red-400/80';

  return (
    <button
      type="button"
      onClick={onClick}
      title={hero ? `${side.toUpperCase()} B${index + 1}: ${hero.name}` : `${side.toUpperCase()} B${index + 1}`}
      aria-label={`${side} ban ${index + 1}${hero ? ` ${hero.name}` : ' empty'}`}
      className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border text-xs font-bold transition-all duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:h-11 sm:w-11 ${sideRing}`}
    >
      {hero ? (
        <HeroBadge
          key={hero.id}
          heroId={hero.id}
          size="md"
          shape="circle"
          dimmed
          className="h-full w-full border-0 animate-draft-lock"
        />
      ) : (
        <span className="text-slate-300 tabular-nums">{index + 1}</span>
      )}
    </button>
  );
}

function SidePickWing({
  side,
  draft,
  isEnemy,
  isActiveSide,
  activeType,
  enemyTeamName,
  activeStepId,
  onSelectStep,
  onClearSlot,
  onChangePickLane,
  playerPools,
}) {
  const picks = side === 'blue' ? draft.bluePicks : draft.redPicks;
  const pickNumbers = side === 'blue' ? BLUE_PICK_NUMBERS : RED_PICK_NUMBERS;
  const activeRing = isEnemy
    ? 'border-amber-400 bg-amber-500/20 ring-2 ring-amber-400/45 animate-turn-beacon'
    : 'border-blue-400 bg-blue-500/20 ring-2 ring-blue-400/45 animate-turn-beacon';

  return (
    <section
      aria-label={`${side === 'blue' ? 'Blue' : 'Red'} side picks`}
      className={`relative flex flex-col overflow-hidden px-2 py-2 lg:py-3 ${
        side === 'blue'
          ? 'bg-gradient-to-r from-blue-950/60 via-blue-950/25 to-transparent lg:pl-0 lg:pr-2'
          : 'bg-gradient-to-l from-red-950/60 via-red-950/25 to-transparent lg:pr-0 lg:pl-2'
      }`}
    >
      {isActiveSide ? (
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-0.5 overflow-hidden bg-white/5">
          <div
            className={`h-full w-1/2 animate-active-sweep ${
              isEnemy
                ? 'bg-gradient-to-r from-transparent via-amber-400 to-transparent'
                : side === 'blue'
                  ? 'bg-gradient-to-r from-transparent via-blue-400 to-transparent'
                  : 'bg-gradient-to-r from-transparent via-red-400 to-transparent'
            }`}
          />
        </div>
      ) : null}

      <div className={`mb-2 flex items-center justify-between gap-2 px-2 ${side === 'blue' ? 'lg:pl-3' : 'lg:pr-3'}`}>
        <div className="flex items-center gap-1.5">
          <span
            className={`font-display text-xs font-bold uppercase tracking-wider ${
              side === 'blue' ? 'text-blue-300' : 'text-red-300'
            }`}
          >
            {side === 'blue' ? 'Blue Side' : 'Red Side'}
          </span>
          {isActiveSide ? (
            <span
              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider animate-turn-beacon ${
                isEnemy
                  ? 'bg-amber-400/20 text-amber-200'
                  : side === 'blue'
                    ? 'bg-blue-400/20 text-blue-200'
                    : 'bg-red-400/20 text-red-200'
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${
                  isEnemy ? 'bg-amber-400' : side === 'blue' ? 'bg-blue-400' : 'bg-red-400'
                }`}
              />
              {activeType === 'ban' ? 'Banning' : 'Picking'}
            </span>
          ) : null}
        </div>
        <span
          className={`truncate rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
            isEnemy
              ? 'border border-amber-400/50 bg-amber-500/15 text-amber-200'
              : 'border border-blue-400/50 bg-blue-500/15 text-blue-200'
          }`}
        >
          {isEnemy ? `ENEMY · ${enemyTeamName}` : 'ALLY'}
        </span>
      </div>

      <div className="space-y-2">
        {picks.map((slot, idx) => {
          const step = findStep(side, 'pick', idx);
          const isSelected = step?.id === activeStepId;
          const heroId = getSlotHeroId(slot);
          const hero = heroId ? getHeroDisplay(heroId) : null;
          const resolvedLane = heroId ? (slot?.lane || inferHeroLane(heroId, playerPools) || '') : '';
          const globalNum = pickNumbers[idx];

          return (
            <div
              key={`${step.id}-${hero?.id ?? 'empty'}`}
              className={`relative flex min-h-[68px] items-center gap-2 overflow-hidden border-y border-white/10 px-3 py-2 transition-colors duration-150 ${
                side === 'blue'
                  ? 'rounded-r-lg border-r lg:border-l-0'
                  : 'rounded-l-lg border-l lg:border-r-0'
              } ${hero ? 'animate-draft-lock' : ''} ${
                isSelected
                  ? activeRing
                  : hero
                    ? isEnemy
                      ? 'border-amber-400/55 bg-surface/85'
                      : 'border-blue-400/45 bg-surface/85'
                    : side === 'blue'
                      ? 'bg-blue-950/25 hover:bg-blue-950/40'
                      : 'bg-red-950/25 hover:bg-red-950/40'
              }`}
            >
              {hero && !hero.isUnknown ? (
                <>
                  <img
                    src={`/heroes/${hero.id}.png`}
                    alt=""
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-y-0 h-full w-28 object-cover opacity-55 ${
                      side === 'blue' ? 'right-0' : 'left-0'
                    }`}
                  />
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-0 ${
                      side === 'blue'
                        ? 'bg-gradient-to-r from-surface via-surface/85 to-transparent'
                        : 'bg-gradient-to-l from-surface via-surface/85 to-transparent'
                    }`}
                  />
                </>
              ) : null}

              <button
                type="button"
                onClick={() => onSelectStep(step)}
                className="relative z-10 flex min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <span className="w-7 shrink-0 font-condensed text-base font-bold text-slate-300 tabular-nums">
                  P{globalNum}
                </span>
                {hero ? (
                  <>
                    <HeroBadge heroId={hero.id} size="sm" shape="circle" />
                    <span className="truncate font-display text-sm font-bold tracking-wide text-slate-50 uppercase">
                      {hero.name}
                    </span>
                  </>
                ) : (
                  <span className={`truncate text-xs ${isSelected ? 'font-semibold text-slate-100' : 'text-muted'}`}>
                    {isSelected ? 'Picking now...' : 'Open slot'}
                  </span>
                )}
              </button>

              {hero && isEnemy ? (
                <select
                  aria-label={`Lane for enemy pick ${hero.name}`}
                  value={resolvedLane}
                  onChange={(e) => onChangePickLane(side, idx, e.target.value)}
                  className="relative z-10 min-h-[30px] shrink-0 rounded border border-border-subtle bg-canvas/90 px-1.5 text-[11px] font-bold text-amber-200 focus-visible:border-accent focus-visible:outline-none"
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
                  aria-label={`Clear ${hero.name}`}
                  className="relative z-10 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted hover:bg-surface-raised hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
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

export function LiveDraftPage({ teamId, onBack }) {
  const [heroSearch, setHeroSearch] = useState('');
  const [laneFilter, setLaneFilter] = useState('All');
  const [isSuggestionOpen, setIsSuggestionOpen] = useState(true);
  const [stagedHeroId, setStagedHeroId] = useState(null);
  const [suggestionTab, setSuggestionTab] = useState('pool');
  const [showPoolRef, setShowPoolRef] = useState(false);
  const [poolQuery, setPoolQuery] = useState('');
  const [sortBy, setSortBy] = useState('pickRate');
  const [selectedStepId, setSelectedStepId] = useState(null);
  const [history, setHistory] = useState([]);
  const [actionError, setActionError] = useState('');
  const [timerDuration, setTimerDuration] = useState(30);
  const [secondsLeft, setSecondsLeft] = useState(30);
  const [timerRunning, setTimerRunning] = useState(false);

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

  useEffect(() => {
    if (!timerDuration || !timerRunning || !activeStep) return undefined;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerDuration, timerRunning, activeStep]);

  const usedHeroIds = useMemo(() => getUsedHeroIds(draft), [draft]);

  const playerBoards = useMemo(() => {
    if (!data) return [];
    const trimmed = poolQuery.trim();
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
  }, [data, poolQuery, sortBy]);

  // Quick lookup set of heroes played by the enemy team so the center grid highlights scouted comfort picks.
  const scoutedHeroSet = useMemo(() => {
    const map = new Map();
    for (const board of playerBoards) {
      for (const entry of board.allHeroes) {
        const prev = map.get(entry.heroId);
        if (!prev || entry.totalGames > prev.totalGames) {
          map.set(entry.heroId, entry);
        }
      }
    }
    return map;
  }, [playerBoards]);

  const filteredGridHeroes = useMemo(() => {
    const q = heroSearch.trim();
    return HEROES.filter((hero) => {
      if (laneFilter !== 'All' && !hero.lanes?.includes(laneFilter)) return false;
      if (q && !matchesHeroQuery(hero, q)) return false;
      return true;
    });
  }, [heroSearch, laneFilter]);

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
    const base = predictEnemyActions({
      draft,
      players: data.players,
      heroStats: data.heroStats,
      matches: data.matches,
      matchPicks: data.matchPicks,
      mode: insightMode,
      includeFilledLanes: suggestionTab === 'flex',
      limit: 12,
    });
    if (suggestionTab === 'synergy') {
      const sorted = [...base.predictions].sort((a, b) => {
        if (b.pairCount !== a.pairCount) return b.pairCount - a.pairCount;
        return b.score - a.score;
      });
      return { ...base, predictions: sorted.slice(0, 5) };
    }
    return { ...base, predictions: base.predictions.slice(0, 5) };
  }, [data, draft, insightMode, suggestionTab]);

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
    if (!step || !heroId) return;
    const isEnemyPick = step.type === 'pick' && step.side === draft.enemySide;
    const lane = isEnemyPick ? inferHeroLane(heroId, poolForInference) : null;
    const next = setDraftSlot(draft, step, heroId, lane);
    commitDraft(next);
    setStagedHeroId(null);
    setSelectedStepId(null);
    setSecondsLeft(timerDuration);
  };

  const handleClearSlot = (step) => {
    if (!step) return;
    const next = setDraftSlot(draft, step, null);
    commitDraft(next);
    setSelectedStepId(step.id);
  };

  const handleSwapSide = () => {
    commitDraft({
      ...draft,
      enemySide: draft.enemySide === 'red' ? 'blue' : 'red',
    });
  };

  const handleMetaPatch = (patch) => {
    commitDraft({ ...draft, ...patch }, false);
  };

  const handleUndo = async () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((list) => list.slice(0, -1));
    await commitDraft(prev, false);
    setSelectedStepId(null);
    setStagedHeroId(null);
  };

  const handleReset = async () => {
    setActionError('');
    try {
      setHistory([]);
      setSelectedStepId(null);
      setStagedHeroId(null);
      setTimerRunning(false);
      setSecondsLeft(timerDuration);
      await repo.resetDraftState(teamId, {
        enemySide: draft.enemySide,
        seriesFormat: draft.seriesFormat,
        gameNumber: draft.gameNumber,
        eventMap: draft.eventMap,
      });
    } catch (err) {
      setActionError(err?.message || 'Could not reset draft.');
    }
  };

  const handleChangePickLane = (side, index, lane) => {
    commitDraft(setPickSlotLane(draft, side, index, lane || null));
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

  const currentMap = EVENT_MAPS.find((m) => m.id === draft.eventMap) ?? EVENT_MAPS[0];
  const mapTheme = MAP_COLOR_CLASS[currentMap.id] ?? MAP_COLOR_CLASS['healing-turtle'];
  const hasAnyMark = usedHeroIds.size > 0;
  const hasPoolQuery = poolQuery.trim().length > 0;
  const maxGames = draft.seriesFormat === 'BO1' ? 1 : draft.seriesFormat === 'BO3' ? 3 : draft.seriesFormat === 'BO5' ? 5 : 7;
  const stagedHero = stagedHeroId ? getHeroDisplay(stagedHeroId) : null;
  const activeStepIsBan = activeStep?.type === 'ban';
  const topSuggestion = insights.predictions[0] ?? null;
  const restSuggestions = insights.predictions.slice(1);
  const topHero = topSuggestion ? getHeroDisplay(topSuggestion.heroId) : null;

  return (
    <div
      className="min-h-screen bg-canvas bg-cover bg-center bg-fixed pb-10 pb-safe"
      style={{
        backgroundImage:
          "linear-gradient(180deg, rgba(9, 9, 11, 0.48) 0%, rgba(9, 9, 11, 0.62) 100%), url('/draft-bg.jpg')",
      }}
    >
      {/* Slim Utility Top Bar */}
      <div className="border-b border-border-subtle bg-canvas/95 pt-safe">
        <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-2 px-3 py-1.5 sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back"
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg border border-border-subtle bg-surface px-2.5 text-xs font-medium text-slate-200 hover:border-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back
            </button>
            <h1 className="truncate text-sm font-bold text-slate-50 sm:text-base">
              {data.team.name}
            </h1>
            {data.team.tag ? (
              <span className="hidden rounded border border-border-subtle bg-surface px-1.5 py-0.5 text-[11px] font-semibold text-accent sm:inline">
                {data.team.tag}
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleSwapSide}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-2.5 text-xs font-semibold text-slate-200 hover:border-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <ArrowLeftRight className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              Swap Side
            </button>
            <button
              type="button"
              onClick={handleUndo}
              disabled={history.length === 0}
              aria-label="Undo"
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-border-subtle bg-surface px-2.5 text-xs font-semibold text-slate-200 hover:border-accent/60 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
              Undo
            </button>
            <button
              type="button"
              onClick={handleReset}
              disabled={!hasAnyMark}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-border-subtle bg-surface px-2.5 text-xs font-semibold text-slate-200 hover:border-rose-400/60 hover:text-rose-200 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset
            </button>
          </div>
        </div>
      </div>

      {/* In-Game Broadcast Header: Blue Bans | Center Crest (Clock + Map) | Red Bans */}
      <header className="border-b border-white/10 bg-gradient-to-r from-blue-950/60 via-surface/95 to-red-950/60 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1680px] flex-col gap-2.5 px-3 py-2 lg:flex-row lg:items-center lg:justify-between lg:px-4">
          {/* Left: Blue Bans + Turn Banner */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5" aria-label="Blue side bans">
              {draft.blueBans.map((heroId, idx) => {
                const step = findStep('blue', 'ban', idx);
                return (
                  <BanCircle
                    key={step.id}
                    side="blue"
                    index={idx}
                    heroId={heroId}
                    isActive={activeStep?.id === step.id}
                    onClick={() => setSelectedStepId(step.id)}
                  />
                );
              })}
            </div>
            {!activeStep || activeStep.side === 'blue' ? (
              <span
                className={`inline-flex items-center gap-1.5 font-display rounded-md border px-3 py-1 text-xs font-bold tracking-wider uppercase ${
                  !activeStep
                    ? 'border-win/50 bg-win/15 text-win'
                    : isEnemyTurn
                      ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                      : 'border-blue-400/60 bg-blue-500/15 text-blue-200'
                }`}
              >
                {activeStep ? (
                  <>
                    <span aria-hidden="true" className="animate-chevron-left">
                      &lt;&lt;&lt;
                    </span>
                    <span>
                      {isEnemyTurn ? 'Enemy Team' : 'Ally Team'}{' '}
                      {activeStep.type === 'ban' ? 'Ban' : 'Pick'}
                    </span>
                  </>
                ) : (
                  'Draft Complete'
                )}
              </span>
            ) : null}
          </div>

          {/* Center: In-Game Draft Clock & Match/Map Crest */}
          <div className="flex flex-wrap items-center justify-center gap-2.5 rounded-lg border border-white/10 bg-canvas/85 px-3 py-1.5">
            <label className="flex items-center gap-1 text-xs">
              <select
                aria-label="Series format"
                value={draft.seriesFormat}
                onChange={(e) => handleMetaPatch({ seriesFormat: e.target.value, gameNumber: 1 })}
                className="min-h-[30px] rounded border border-border-subtle bg-surface px-1.5 font-display text-xs font-bold text-slate-100 focus-visible:border-accent focus-visible:outline-none"
              >
                {SERIES_FORMATS.map((fmt) => (
                  <option key={fmt} value={fmt}>
                    {fmt}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-1 text-xs">
              <select
                aria-label="Game number"
                value={Math.min(draft.gameNumber, maxGames)}
                onChange={(e) => handleMetaPatch({ gameNumber: Number(e.target.value) })}
                className="min-h-[30px] rounded border border-border-subtle bg-surface px-1.5 font-display text-xs font-bold text-slate-100 tabular-nums focus-visible:border-accent focus-visible:outline-none"
              >
                {Array.from({ length: maxGames }, (_, i) => i + 1).map((num) => (
                  <option key={num} value={num}>
                    G{num}
                  </option>
                ))}
              </select>
            </label>

            <div className="h-5 w-px bg-border-subtle" aria-hidden="true" />

            <div className="flex items-center gap-1.5" aria-label="Draft turn timer">
              <Timer
                className={`h-4 w-4 shrink-0 ${
                  !timerDuration || !activeStep
                    ? 'text-muted'
                    : secondsLeft <= 5
                      ? 'text-loss animate-turn-beacon'
                      : secondsLeft <= 10
                        ? 'text-pick'
                        : 'text-accent'
                }`}
                aria-hidden="true"
              />
              {timerDuration > 0 ? (
                <>
                  <span
                    className={`min-w-[44px] text-center font-condensed text-3xl leading-none font-bold tabular-nums ${
                      !activeStep
                        ? 'text-muted'
                        : secondsLeft <= 5
                          ? 'text-loss animate-turn-beacon'
                          : secondsLeft <= 10
                            ? 'text-pick'
                            : 'text-slate-50'
                    }`}
                  >
                    0:{String(secondsLeft).padStart(2, '0')}
                  </span>
                  <button
                    type="button"
                    disabled={!activeStep}
                    onClick={() => {
                      if (secondsLeft === 0) setSecondsLeft(timerDuration);
                      setTimerRunning((v) => !v);
                    }}
                    aria-label={timerRunning ? 'Pause draft timer' : 'Start draft timer'}
                    className="inline-flex h-7 w-7 items-center justify-center rounded border border-border-subtle bg-surface text-slate-100 hover:border-accent/60 disabled:opacity-40"
                  >
                    {timerRunning ? (
                      <Pause className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <Play className="h-3 w-3" aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTimerRunning(false);
                      setSecondsLeft(timerDuration);
                    }}
                    aria-label="Reset turn timer"
                    title="Reset turn timer"
                    className="inline-flex h-7 items-center rounded border border-border-subtle bg-surface px-1.5 text-[11px] font-bold text-muted hover:text-slate-100"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  </button>
                </>
              ) : null}
              <select
                aria-label="Turn timer duration"
                value={timerDuration}
                onChange={(e) => {
                  const nextDur = Number(e.target.value);
                  setTimerDuration(nextDur);
                  setSecondsLeft(nextDur);
                  setTimerRunning(false);
                }}
                className="min-h-[28px] rounded border border-border-subtle bg-surface px-1.5 text-[11px] font-bold text-muted focus-visible:border-accent focus-visible:outline-none"
              >
                <option value={0}>Timer: Off</option>
                <option value={30}>30s</option>
                <option value={45}>45s</option>
                <option value={60}>60s</option>
              </select>
            </div>

            <div className="h-5 w-px bg-border-subtle" aria-hidden="true" />

            <label className="flex items-center gap-1.5 text-xs">
              <Compass className={`h-4 w-4 shrink-0 ${mapTheme.accent}`} aria-hidden="true" />
              <select
                aria-label="Event map"
                value={draft.eventMap}
                onChange={(e) => handleMetaPatch({ eventMap: e.target.value })}
                className={`min-h-[30px] rounded border px-2 font-display text-xs font-bold transition-colors focus-visible:border-accent focus-visible:outline-none ${mapTheme.badge}`}
              >
                {EVENT_MAPS.map((map) => (
                  <option key={map.id} value={map.id} className="bg-canvas text-slate-100">
                    {map.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Right: Red Turn Banner + Red Bans (5..1 mirrored broadcast style) */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 self-end lg:self-auto" aria-label="Red side bans">
            {activeStep && activeStep.side === 'red' ? (
              <span
                className={`inline-flex items-center gap-1.5 font-display rounded-md border px-3 py-1 text-xs font-bold tracking-wider uppercase ${
                  isEnemyTurn
                    ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                    : 'border-red-400/60 bg-red-500/15 text-red-200'
                }`}
              >
                <span>
                  {isEnemyTurn ? 'Enemy Team' : 'Ally Team'}{' '}
                  {activeStep.type === 'ban' ? 'Ban' : 'Pick'}
                </span>
                <span aria-hidden="true" className="animate-chevron-right">
                  &gt;&gt;&gt;
                </span>
              </span>
            ) : null}
            <div className="flex items-center gap-1.5">
              {[4, 3, 2, 1, 0].map((idx) => {
                const step = findStep('red', 'ban', idx);
                return (
                  <BanCircle
                    key={step.id}
                    side="red"
                    index={idx}
                    heroId={draft.redBans[idx]}
                    isActive={activeStep?.id === step.id}
                    onClick={() => setSelectedStepId(step.id)}
                  />
                );
              })}
            </div>
          </div>
        </div>

        {/* Tactical Map Hint */}
        <div className="border-t border-white/5 bg-canvas/55 px-3 py-1 text-center text-[11px] text-muted">
          <span className={`font-semibold ${mapTheme.accent}`}>{currentMap.name}:</span> {currentMap.hint}
        </div>
      </header>

      <main className="mx-auto max-w-[1680px] space-y-5 pt-2">
        {actionError ? (
          <div
            role="alert"
            className="mx-3 rounded-lg border border-loss/50 bg-loss/10 px-3 py-2 text-xs text-rose-200 sm:mx-4"
          >
            {actionError}
          </div>
        ) : null}

        {/* Full-Bleed Symmetrical 3-Column In-Game Draft Arena */}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[240px_minmax(0,1fr)_240px] xl:grid-cols-[265px_minmax(0,1fr)_265px]">
          {/* Left Wing: Blue Picks */}
          <SidePickWing
            side="blue"
            draft={draft}
            isEnemy={draft.enemySide === 'blue'}
            isActiveSide={activeStep?.side === 'blue'}
            activeType={activeStep?.type}
            enemyTeamName={data.team.tag || data.team.name}
            activeStepId={activeStep?.id ?? null}
            onSelectStep={(step) => setSelectedStepId(step.id)}
            onClearSlot={handleClearSlot}
            onChangePickLane={handleChangePickLane}
            playerPools={poolForInference}
          />

          {/* Center Stage: Borderless Floating Hero Picker */}
          <section
            aria-label="Hero selection grid"
            className="flex flex-col px-3 py-1 sm:px-4"
          >
            <div className="flex flex-col gap-2 border-b border-white/10 pb-2 sm:flex-row sm:items-center">
              <div className="relative sm:w-52">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={heroSearch}
                  onChange={(e) => setHeroSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape' && heroSearch) setHeroSearch('');
                  }}
                  placeholder="Search hero (yz, haya...)"
                  aria-label="Filter hero picker"
                  className="min-h-[38px] w-full rounded-lg border border-border-subtle bg-canvas py-1 pr-7 pl-8 text-xs text-slate-100 placeholder:text-muted/80 focus-visible:border-accent focus-visible:outline-none"
                />
                {heroSearch ? (
                  <button
                    type="button"
                    onClick={() => setHeroSearch('')}
                    aria-label="Clear filter"
                    className="absolute top-1/2 right-1 -translate-y-1/2 rounded p-1 text-muted hover:text-slate-100"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>

              <div className="flex flex-1 flex-wrap items-center gap-1" role="tablist" aria-label="Filter heroes by lane">
                {LANE_FILTERS.map((lane) => {
                  const active = laneFilter === lane;
                  return (
                    <button
                      key={lane}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setLaneFilter(lane)}
                      className={`min-h-[36px] border-b-2 px-3 font-display text-xs font-bold tracking-wide uppercase transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                        active
                          ? (LANE_TAB_ACTIVE_CLASS[lane] ?? 'border-accent text-accent')
                          : 'border-transparent text-muted hover:text-slate-200'
                      }`}
                    >
                      {lane}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Scrollable Hero Picker Grid */}
            <div
              className="mt-3 max-h-[450px] overflow-y-auto pr-1 pb-4"
              style={{
                maskImage: 'linear-gradient(to bottom, black 90%, transparent 100%)',
                WebkitMaskImage: 'linear-gradient(to bottom, black 90%, transparent 100%)',
              }}
            >
              {filteredGridHeroes.length === 0 ? (
                <p className="py-10 text-center text-xs text-muted">
                  No heroes match &ldquo;{heroSearch.trim()}&rdquo; in {laneFilter}.
                </p>
              ) : (
                <div className="grid grid-cols-5 gap-2 sm:grid-cols-7 md:grid-cols-8 xl:grid-cols-9">
                  {filteredGridHeroes.map((hero) => {
                    const isUsed = usedHeroIds.has(hero.id);
                    const isStaged = stagedHeroId === hero.id;
                    const scoutHit = scoutedHeroSet.get(hero.id);
                    const primaryRole = hero.roles?.[0] ?? 'Unknown';
                    const roleClass = ROLE_RING_CLASS[primaryRole] ?? ROLE_RING_CLASS.Unknown;

                    return (
                      <button
                        key={hero.id}
                        type="button"
                        disabled={isUsed || !activeStep}
                        onClick={() => setStagedHeroId((prev) => (prev === hero.id ? null : hero.id))}
                        onDoubleClick={() => {
                          if (!isUsed && activeStep) handleAssignHero(activeStep, hero.id);
                        }}
                        title={`${hero.name}${scoutHit ? ` · Enemy pool (${scoutHit.totalWins}/${scoutHit.totalGames})` : ''}`}
                        className={`group relative flex flex-col items-center p-1 text-center transition-transform duration-150 active:scale-95 focus:outline-none ${
                          isUsed ? 'cursor-not-allowed opacity-25 grayscale' : ''
                        }`}
                      >
                        <span
                          className={`relative flex h-13 w-13 items-center justify-center rounded-full border-2 text-xs font-bold shadow-sm transition-all group-hover:scale-105 group-hover:ring-2 group-hover:ring-white/30 group-focus-visible:ring-2 group-focus-visible:ring-accent ${roleClass} ${
                            isStaged ? 'ring-2 ring-accent ring-offset-2 ring-offset-canvas' : ''
                          }`}
                        >
                          <HeroBadge
                            heroId={hero.id}
                            size="lg"
                            shape="circle"
                            className="h-full w-full border-0"
                          />
                          {scoutHit && !isUsed ? (
                            <span
                              title="In enemy scouted pool"
                              className={`absolute -top-0.5 -right-0.5 z-10 h-3 w-3 rounded-full border-2 border-surface ${
                                scoutHit.comfortTier ? COMFORT_DOT_CLASS[scoutHit.comfortTier] : 'bg-amber-400'
                              }`}
                            />
                          ) : null}
                        </span>
                        <span className="mt-1 w-full truncate text-[11px] font-medium text-slate-200">
                          {hero.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Bottom Centered Action Bar */}
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2 border-t border-white/10 pt-3">
              {activeStep ? (
                <>
                  <button
                    type="button"
                    disabled={!stagedHero}
                    onClick={() => stagedHero && handleAssignHero(activeStep, stagedHero.id)}
                    className={`min-h-[44px] min-w-[200px] rounded-lg border px-6 font-display text-sm font-bold tracking-wider uppercase transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-40 ${
                      activeStepIsBan
                        ? 'border-rose-400/80 bg-rose-600 text-white hover:bg-rose-500'
                        : isEnemyTurn
                          ? 'border-amber-300/80 bg-pick text-canvas hover:brightness-110'
                          : 'border-blue-400/80 bg-blue-600 text-white hover:bg-blue-500'
                    }`}
                  >
                    {stagedHero
                      ? `${activeStepIsBan ? 'Ban' : 'Lock In'} ${stagedHero.name}`
                      : activeStepIsBan
                        ? 'Select Hero to Ban'
                        : 'Select Hero to Lock In'}
                  </button>
                  {selectedStepId && nextStep && selectedStepId !== nextStep.id ? (
                    <button
                      type="button"
                      onClick={() => setSelectedStepId(null)}
                      className="min-h-[44px] rounded-xl border border-border-subtle bg-canvas px-3 text-xs font-semibold text-accent hover:border-accent/60"
                    >
                      Jump to {nextStep.side.toUpperCase()} {nextStep.label}
                    </button>
                  ) : null}
                </>
              ) : (
                <span className="rounded-lg border border-win/40 bg-win/10 px-4 py-2 text-xs font-semibold text-win">
                  All 20 tournament draft slots filled
                </span>
              )}
            </div>
          </section>

          {/* Right Wing: Red Picks (Aligned 1:1 with Blue Picks) */}
          <SidePickWing
            side="red"
            draft={draft}
            isEnemy={draft.enemySide === 'red'}
            isActiveSide={activeStep?.side === 'red'}
            activeType={activeStep?.type}
            enemyTeamName={data.team.tag || data.team.name}
            activeStepId={activeStep?.id ?? null}
            onSelectStep={(step) => setSelectedStepId(step.id)}
            onClearSlot={handleClearSlot}
            onChangePickLane={handleChangePickLane}
            playerPools={poolForInference}
          />
        </div>

        {/* Floating Closable Scout Suggestion Overlay */}
        {isSuggestionOpen ? (
          <aside
            aria-label="Scout suggestions"
            className="animate-panel-reveal fixed right-4 bottom-4 z-30 w-[330px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-accent/45 bg-surface/95 shadow-2xl shadow-black/80 backdrop-blur-md pb-safe"
          >
            <div className="flex items-center justify-between gap-2 border-b border-border-subtle bg-canvas/70 px-3 py-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <Sparkles className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                <h2 className="truncate font-display text-xs font-bold tracking-wide text-slate-50 uppercase">
                  Scout Suggestion · {getShortTurnLabel(activeStep, draft.enemySide)}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsSuggestionOpen(false)}
                aria-label="Close Scout Suggestion"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted hover:bg-surface-raised hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-3 border-b border-border-subtle bg-canvas/40 text-xs font-semibold">
              {SUGGESTION_TABS.map((tab) => {
                const active = suggestionTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSuggestionTab(tab.id)}
                    className={`min-h-[34px] border-b-2 transition-colors ${
                      active
                        ? 'border-accent text-accent'
                        : 'border-transparent text-muted hover:text-slate-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1 border-b border-border-subtle/70 px-3 py-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-muted">
                Open:
              </span>
              {CORE_LANES.map((lane) => {
                const open = insights.openLanes.includes(lane);
                return (
                  <span
                    key={lane}
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                      open
                        ? 'bg-accent/15 text-accent'
                        : 'bg-surface-raised text-muted line-through opacity-50'
                    }`}
                  >
                    {LANE_SHORT[lane]}
                  </span>
                );
              })}
            </div>

            {!topSuggestion ? (
              <p className="px-3 py-6 text-center text-xs text-muted">
                No open scouting predictions left. Add hero stats on the Roster tab or switch to
                the Flex tab.
              </p>
            ) : (
              <div className="max-h-[55vh] space-y-2 overflow-y-auto p-2.5">
                <div
                  key={topSuggestion.heroId}
                  className="animate-panel-reveal relative overflow-hidden rounded-lg border border-amber-400/55 bg-surface"
                >
                  <div className="relative h-28 overflow-hidden">
                    {!topHero.isUnknown ? (
                      <img
                        src={`/heroes/${topHero.id}.png`}
                        alt=""
                        aria-hidden="true"
                        className="h-full w-full object-cover object-top opacity-75"
                      />
                    ) : null}
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-canvas via-canvas/60 to-transparent"
                    />
                    <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-2.5">
                      <div className="min-w-0">
                        <div className="truncate font-display text-lg font-bold tracking-wide text-slate-50 uppercase">
                          {topHero.name}
                        </div>
                        <div className="truncate text-[11px] font-medium text-slate-200 tabular-nums">
                          {topSuggestion.playerIgn} · {LANE_SHORT[topSuggestion.lane] ?? topSuggestion.lane} ·{' '}
                          <span className={getWinRateClass(topSuggestion.winRate)}>
                            {formatPercent(topSuggestion.winRate)} WR ({topSuggestion.totalWins}/
                            {topSuggestion.totalGames})
                          </span>
                        </div>
                        {topSuggestion.pairedWith ? (
                          <div className="mt-0.5 text-[11px] font-semibold text-amber-300">
                            Synergy w/ {getHeroDisplay(topSuggestion.pairedWith).name} ({topSuggestion.pairCount}x)
                          </div>
                        ) : null}
                      </div>
                      <span className="shrink-0 rounded bg-amber-400 px-2 py-0.5 font-condensed text-2xl leading-none font-bold text-canvas tabular-nums">
                        {formatPercent(topSuggestion.pickRate)}
                      </span>
                    </div>
                  </div>

                  {activeStep ? (
                    <button
                      type="button"
                      onClick={() => handleAssignHero(activeStep, topSuggestion.heroId)}
                      className={`w-full min-h-[36px] border-t font-display text-xs font-bold tracking-wider uppercase transition-colors ${
                        activeStepIsBan
                          ? 'border-rose-400/50 bg-rose-600/25 text-rose-100 hover:bg-rose-600/40'
                          : isEnemyTurn
                            ? 'border-amber-400/50 bg-amber-500/20 text-amber-100 hover:bg-amber-500/35'
                            : 'border-cyan-400/50 bg-cyan-500/20 text-cyan-100 hover:bg-cyan-500/35'
                      }`}
                    >
                      {activeStepIsBan ? `Ban ${topHero.name}` : `Lock ${topHero.name}`}
                    </button>
                  ) : null}
                </div>

                {restSuggestions.length > 0 ? (
                  <ul className="space-y-1.5">
                    {restSuggestions.map((item, idx) => {
                      const hero = getHeroDisplay(item.heroId);
                      const pctWidth = Math.max(12, Math.round((item.pickRate ?? 0) * 100));
                      return (
                        <li key={item.heroId}>
                          <button
                            type="button"
                            disabled={!activeStep}
                            onClick={() => activeStep && handleAssignHero(activeStep, item.heroId)}
                            className="relative flex w-full min-h-[38px] items-center gap-2 overflow-hidden rounded-md border border-border-subtle bg-canvas/70 px-2 py-1 text-left transition-colors hover:border-accent/60 disabled:cursor-default"
                          >
                            <span
                              aria-hidden="true"
                              style={{ transform: `scaleX(${pctWidth / 100})` }}
                              className="pointer-events-none absolute inset-y-0 left-0 w-full origin-left bg-accent/20 transition-transform duration-300 ease-out"
                            />
                            <span className="relative z-10 w-4 text-[11px] font-bold text-muted tabular-nums">
                              {idx + 2}
                            </span>
                            <HeroBadge heroId={item.heroId} size="sm" />
                            <div className="relative z-10 min-w-0 flex-1">
                              <div className="truncate text-xs font-semibold text-slate-100">
                                {hero.name}
                              </div>
                              <div className="truncate text-[10px] text-muted tabular-nums">
                                {item.playerIgn} · {formatPercent(item.winRate)} WR ({item.totalWins}/
                                {item.totalGames})
                              </div>
                            </div>
                            <span className="relative z-10 shrink-0 text-[10px] font-bold text-slate-300 uppercase">
                              {LANE_SHORT[item.lane] ?? item.lane}
                            </span>
                            <span className="relative z-10 shrink-0 text-xs font-bold text-slate-100 tabular-nums">
                              {formatPercent(item.pickRate)}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </div>
            )}
          </aside>
        ) : (
          <button
            type="button"
            onClick={() => setIsSuggestionOpen(true)}
            className="fixed right-4 bottom-4 z-30 inline-flex min-h-[42px] items-center gap-2 rounded-full border border-accent/60 bg-surface/95 px-4 font-display text-xs font-bold tracking-wider text-accent uppercase shadow-xl shadow-black/70 backdrop-blur-md transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>Scout Suggestion</span>
            {insights.predictions.length > 0 ? (
              <span className="rounded-full bg-accent px-1.5 py-0.5 text-[10px] font-bold text-canvas tabular-nums">
                {insights.predictions.length}
              </span>
            ) : null}
          </button>
        )}

        {/* Collapsible Enemy Hero Pool Reference */}
        <section className="mx-3 rounded-xl border border-border-subtle bg-surface p-3 sm:mx-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowPoolRef((v) => !v)}
              aria-expanded={showPoolRef}
              className="inline-flex min-h-[38px] items-center gap-2 text-sm font-bold text-slate-100 hover:text-accent"
            >
              {showPoolRef ? (
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              )}
              Enemy Hero Pool Reference ({playerBoards.length} players)
            </button>

            {showPoolRef ? (
              <div className="flex flex-1 flex-col gap-2 sm:max-w-xl sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={poolQuery}
                    onChange={(e) => setPoolQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape' && poolQuery) setPoolQuery('');
                    }}
                    placeholder="Search scouted pool (yz, bene, haya...)"
                    aria-label="Search hero across all players"
                    className="min-h-[38px] w-full rounded-lg border border-border-subtle bg-canvas py-1 pr-9 pl-9 text-xs text-slate-100 placeholder:text-muted/80 focus-visible:border-accent focus-visible:outline-none"
                  />
                  {poolQuery ? (
                    <button
                      type="button"
                      onClick={() => setPoolQuery('')}
                      aria-label="Clear hero search"
                      className="absolute top-1/2 right-1 -translate-y-1/2 rounded p-1 text-muted hover:text-slate-100"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>

                <div
                  className="grid shrink-0 grid-cols-3 rounded-lg border border-border-subtle bg-canvas p-0.5"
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
                        className={`min-h-[34px] rounded-md px-2.5 text-xs font-semibold transition-colors ${
                          active ? 'bg-accent/20 text-accent' : 'text-muted hover:text-slate-100'
                        }`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>

          {showPoolRef ? (
            <div className="mt-3">
              {playerBoards.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border-subtle px-3 py-6 text-center text-xs text-muted">
                  No players on this roster yet. Add players on the Roster tab to unlock Scout
                  Suggestions.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                  {playerBoards.map(({ player, totalPoolGames, totalHeroCount, heroes }) => (
                    <section
                      key={player.id}
                      aria-label={`${player.ign} (${player.lane})`}
                      className="flex min-w-0 flex-col rounded-xl border border-border-subtle bg-canvas/55 p-2.5"
                    >
                      <div className="mb-2 flex items-center justify-between gap-2 border-b border-border-subtle pb-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span
                            className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-bold tracking-wide uppercase ${
                              LANE_BADGE_CLASS[player.lane] ?? LANE_BADGE_CLASS.Sub
                            }`}
                          >
                            {player.lane}
                          </span>
                          <h3 className="truncate text-sm font-bold text-slate-100" title={player.ign}>
                            {player.ign}
                          </h3>
                        </div>
                        <div className="shrink-0 text-right text-[11px] text-muted tabular-nums">
                          <span>
                            {hasPoolQuery ? `${heroes.length}/${totalHeroCount}` : `${totalHeroCount}`}h
                          </span>
                          <span className="mx-1 text-border-subtle">·</span>
                          <span>{totalPoolGames}g</span>
                        </div>
                      </div>

                      {heroes.length === 0 ? (
                        <p className="rounded-lg border border-dashed border-border-subtle px-2 py-4 text-center text-xs text-muted">
                          {hasPoolQuery ? `No match for "${poolQuery.trim()}".` : 'No hero stats logged yet.'}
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
            </div>
          ) : null}
        </section>
      </main>
    </div>
  );
}

export default LiveDraftPage;
