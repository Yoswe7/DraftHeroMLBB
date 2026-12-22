import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, RotateCcw, Search, X } from 'lucide-react';
import { HeroBadge } from '../../components/HeroBadge.jsx';
import { getHeroDisplay, matchesHeroQuery } from '../../data/heroes.js';
import { repo } from '../../db/repository.js';
import { db } from '../../db/schema.js';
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
          className={`min-h-[40px] rounded-md border px-2 text-xs font-semibold tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-canvas ${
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
          className={`min-h-[40px] rounded-md border px-2 text-xs font-semibold tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-canvas ${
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
          className={`min-h-[40px] rounded-md border px-2 text-xs font-semibold tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-canvas ${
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
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState('pickRate');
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

  const draftSets = useMemo(() => {
    const state = data?.draftState;
    return {
      banned: new Set(state?.bannedHeroIds ?? []),
      ours: new Set(state?.ourPickedHeroIds ?? []),
      enemy: new Set(state?.enemyPickedHeroIds ?? []),
    };
  }, [data?.draftState]);

  const playerBoards = useMemo(() => {
    if (!data) return [];
    const trimmed = query.trim();
    const activePlayers = sortPlayers(data.players.filter((p) => p.deletedAt == null));
    const boards = [];
    for (const player of activePlayers) {
      const pool = computePlayerHeroPool(player, data.heroStats, data.matches, data.matchPicks);
      // Omit empty Sub slots so the draft board stays focused on active picks.
      if (player.lane === 'Sub' && pool.heroes.length === 0) continue;
      const sorted = sortHeroPool(pool.heroes, sortBy);
      const visible = trimmed ? sorted.filter((entry) => matchesHeroQuery(entry.heroId, trimmed)) : sorted;
      boards.push({
        player,
        totalPoolGames: pool.totalGames,
        totalHeroCount: sorted.length,
        heroes: visible,
      });
    }
    return boards;
  }, [data, query, sortBy]);

  const runAction = async (fn) => {
    setActionError('');
    try {
      await fn();
    } catch (err) {
      setActionError(err?.message || 'Could not update draft state.');
    }
  };

  const handleBan = (heroId) => runAction(() => repo.toggleDraftBan(teamId, heroId));
  const handleOurs = (heroId) => runAction(() => repo.toggleDraftOurPick(teamId, heroId));
  const handleEnemy = (heroId) => runAction(() => repo.toggleDraftEnemyPick(teamId, heroId));
  const handleReset = () => runAction(() => repo.resetDraftState(teamId));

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

  const bannedCount = draftSets.banned.size;
  const oursCount = draftSets.ours.size;
  const enemyCount = draftSets.enemy.size;
  const hasAnyMark = bannedCount + oursCount + enemyCount > 0;
  const hasQuery = query.trim().length > 0;

  return (
    <div className="min-h-screen bg-canvas pb-8 pb-safe">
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
              <h1 className="truncate text-base font-bold tracking-tight text-slate-50 sm:text-lg" title={data.team.name}>
                {data.team.name}
              </h1>
              {data.team.tag ? (
                <span className="hidden shrink-0 rounded-md border border-border-subtle bg-surface px-1.5 py-0.5 text-xs font-semibold text-accent sm:inline">
                  {data.team.tag}
                </span>
              ) : null}
            </div>

            <div
              className="flex items-center gap-1 rounded-full border border-border-subtle bg-surface px-2.5 py-1 text-xs font-semibold tabular-nums"
              aria-label={`Draft counts: ${bannedCount} banned, ${oursCount} ours, ${enemyCount} enemy`}
            >
              <span className="text-rose-300" title="Banned">
                B {bannedCount}
              </span>
              <span className="text-border-subtle">·</span>
              <span className="text-cyan-300" title="Our picks">
                O {oursCount}
              </span>
              <span className="text-border-subtle">·</span>
              <span className="text-amber-300" title="Enemy picks">
                E {enemyCount}
              </span>
            </div>

            <button
              type="button"
              onClick={handleReset}
              disabled={!hasAnyMark}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-3 text-xs font-semibold text-slate-200 transition-colors hover:border-rose-400/60 hover:text-rose-200 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset Draft
            </button>
          </div>

          <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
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
        </div>
      </header>

      <main className="mx-auto max-w-[1600px] px-3 pt-2 sm:px-4">
        <p className="mb-3 text-xs text-muted">
          Toggles are team-wide — flex picks highlight across every player.
        </p>

        {actionError ? (
          <div
            role="alert"
            className="mb-3 rounded-lg border border-loss/50 bg-loss/10 px-3 py-2 text-xs text-rose-200"
          >
            {actionError}
          </div>
        ) : null}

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
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="shrink-0 rounded border border-border-subtle bg-surface-raised px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-accent uppercase">
                        {player.lane}
                      </span>
                      <h2 className="truncate text-sm font-bold text-slate-100" title={player.ign}>
                        {player.ign}
                      </h2>
                    </div>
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
                          onBan={handleBan}
                          onOurs={handleOurs}
                          onEnemy={handleEnemy}
                        />
                      );
                    })}
                  </ul>
                )}
              </section>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

export default LiveDraftPage;
