import { Suspense, lazy, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  BarChart3,
  Check,
  Edit3,
  FileText,
  History,
  Share2,
  Swords,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { db } from '../../db/schema.js';
import { repo } from '../../db/repository.js';
import { computeTeamSummary } from '../../domain/stats.js';
import { RosterTab } from './RosterTab.jsx';
import { MatchLogTab } from './MatchLogTab.jsx';
import { NotesBansTab } from './NotesBansTab.jsx';
import { ShareTab } from './ShareTab.jsx';

const AnalyticsTab = lazy(() => import('./AnalyticsTab.jsx'));

const TABS = [
  { id: 'roster', label: 'Roster', icon: Users },
  { id: 'matches', label: 'Matches', icon: History },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'notes', label: 'Notes', icon: FileText },
  { id: 'share', label: 'Share', icon: Share2 },
];

const EMPTY_DATA = { team: null, players: [], heroStats: [], matches: [], matchPicks: [] };

function isActive(row) {
  return row != null && row.deletedAt == null;
}

function TeamMetaEditor({ team, onClose }) {
  const [name, setName] = useState(team.name);
  const [tag, setTag] = useState(team.tag ?? '');
  const [region, setRegion] = useState(team.region ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Team name is required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await repo.updateTeam(team.id, { name: trimmed, tag, region });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update team.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-3 rounded-xl border border-border-subtle bg-surface-raised p-3.5 sm:p-4"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
        <label className="flex flex-col gap-1 sm:col-span-6">
          <span className="text-xs font-medium text-muted">Team name</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
            placeholder="e.g. ONIC PH"
            className="min-h-[42px] rounded-lg border border-border-subtle bg-surface px-3 text-sm text-slate-100 placeholder:text-muted/70 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          />
        </label>
        <label className="flex flex-col gap-1 sm:col-span-3">
          <span className="text-xs font-medium text-muted">Tag</span>
          <input
            type="text"
            value={tag}
            onChange={(e) => setTag(e.target.value)}
            placeholder="e.g. ONIC"
            className="min-h-[42px] rounded-lg border border-border-subtle bg-surface px-3 text-sm text-slate-100 placeholder:text-muted/70 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          />
        </label>
        <label className="flex flex-col gap-1 sm:col-span-3">
          <span className="text-xs font-medium text-muted">Region</span>
          <input
            type="text"
            value={region}
            onChange={(e) => setRegion(e.target.value)}
            placeholder="e.g. PH"
            className="min-h-[42px] rounded-lg border border-border-subtle bg-surface px-3 text-sm text-slate-100 placeholder:text-muted/70 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          />
        </label>
      </div>

      {error ? <p className="text-xs font-medium text-loss">{error}</p> : null}

      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-3 text-sm font-medium text-slate-200 hover:bg-white/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:opacity-50"
        >
          <X aria-hidden="true" className="h-4 w-4" />
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-accent px-3.5 text-sm font-semibold text-canvas hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
        >
          <Check aria-hidden="true" className="h-4 w-4" />
          {saving ? 'Saving...' : 'Save team'}
        </button>
      </div>
    </form>
  );
}

function AnalyticsFallback() {
  return (
    <div className="rounded-xl border border-border-subtle bg-surface p-8 text-center">
      <p className="text-sm text-muted">Loading analytics charts...</p>
    </div>
  );
}

export function TeamPage({ teamId, onBack, onOpenDraft }) {
  const [activeTab, setActiveTab] = useState('roster');
  const [editingMeta, setEditingMeta] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);

  const data = useLiveQuery(async () => {
    if (!teamId) {
      return { team: null, players: [], heroStats: [], matches: [], matchPicks: [] };
    }
    const [team, players, heroStats, matches, matchPicks] = await Promise.all([
      db.teams.get(teamId),
      db.players.where('teamId').equals(teamId).toArray(),
      db.hero_stats.where('teamId').equals(teamId).toArray(),
      db.matches.where('teamId').equals(teamId).toArray(),
      db.match_picks.where('teamId').equals(teamId).toArray(),
    ]);
    return {
      team: isActive(team) ? team : null,
      players: players.filter(isActive),
      heroStats: heroStats.filter(isActive),
      matches: matches.filter(isActive),
      matchPicks: matchPicks.filter(isActive),
    };
  }, [teamId]);

  const { team, players, heroStats, matches, matchPicks } = data ?? EMPTY_DATA;

  const summary = useMemo(
    () => computeTeamSummary(players, heroStats, matches, matchPicks),
    [players, heroStats, matches, matchPicks],
  );

  async function handleConfirmDelete() {
    setDeleting(true);
    setDeleteError('');
    try {
      await repo.softDeleteTeam(teamId);
      onBack?.();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Failed to delete team.');
      setDeleting(false);
    }
  }

  if (data === undefined) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
        <div className="rounded-xl border border-border-subtle bg-surface p-6 text-sm text-muted">
          Loading team scout...
        </div>
      </div>
    );
  }

  if (!team) {
    return (
      <div className="mx-auto flex w-full max-w-xl flex-col items-center px-4 py-12 text-center">
        <div className="w-full rounded-xl border border-border-subtle bg-surface p-6 sm:p-8">
          <h1 className="text-xl font-bold tracking-tight text-slate-100">Team not found</h1>
          <p className="mt-2 text-sm text-muted">
            This team may have been deleted or does not exist on this device.
          </p>
          <button
            type="button"
            onClick={() => onBack?.()}
            className="mt-5 inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-canvas hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            Back to Teams
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-3 pb-10 pt-4 sm:px-6 sm:pt-5">
      <header className="space-y-3 border-b border-border-subtle pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onBack?.()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-muted transition-colors hover:bg-surface hover:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            Teams
          </button>

          <div className="flex items-center gap-2">
            {!confirmingDelete ? (
              <button
                type="button"
                onClick={() => setConfirmingDelete(true)}
                aria-label="Delete team"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-3 text-xs font-medium text-muted transition-colors hover:border-loss/50 hover:text-loss focus:outline-none focus-visible:ring-2 focus-visible:ring-loss/50"
              >
                <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Delete</span>
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-loss/40 bg-loss/10 px-2.5 py-1">
                <span className="text-xs font-medium text-loss">Delete team?</span>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleConfirmDelete}
                  className="inline-flex min-h-[34px] items-center rounded-md bg-loss px-2.5 text-xs font-semibold text-canvas hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-loss/60 disabled:opacity-50"
                >
                  {deleting ? 'Deleting...' : 'Confirm'}
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => {
                    setConfirmingDelete(false);
                    setDeleteError('');
                  }}
                  className="inline-flex min-h-[34px] items-center rounded-md border border-border-subtle bg-surface px-2.5 text-xs font-medium text-slate-200 hover:bg-white/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:opacity-50"
                >
                  Cancel
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => onOpenDraft?.(team.id)}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-accent px-4 text-sm font-bold text-canvas transition-all hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
            >
              <Swords aria-hidden="true" className="h-4 w-4" />
              Live Draft
            </button>
          </div>
        </div>

        {deleteError ? <p className="text-xs font-medium text-loss">{deleteError}</p> : null}

        {editingMeta ? (
          <TeamMetaEditor key={team.id} team={team} onClose={() => setEditingMeta(false)} />
        ) : (
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-2xl font-bold tracking-tight text-slate-50">
                  {team.name}
                </h1>
                {team.tag ? (
                  <span className="rounded-md border border-border-subtle bg-surface-raised px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-slate-200">
                    {team.tag}
                  </span>
                ) : null}
                {team.region ? (
                  <span className="rounded-md border border-border-subtle bg-surface px-2 py-0.5 text-xs font-medium text-muted">
                    {team.region}
                  </span>
                ) : null}
                <button
                  type="button"
                  onClick={() => setEditingMeta(true)}
                  aria-label="Edit team details"
                  className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface hover:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                >
                  <Edit3 aria-hidden="true" className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted tabular-nums">
                <span>
                  <strong className="font-semibold text-slate-200">{players.length}</strong>{' '}
                  {players.length === 1 ? 'player' : 'players'}
                </span>
                <span>
                  <strong className="font-semibold text-slate-200">{summary.matchCount}</strong>{' '}
                  {summary.matchCount === 1 ? 'match' : 'matches'}
                </span>
                {summary.matchCount > 0 ? (
                  <span>
                    <strong className="font-semibold text-win">{summary.wins}W</strong>
                    <span className="mx-1 text-muted/60">/</span>
                    <strong className="font-semibold text-loss">{summary.losses}L</strong>
                  </span>
                ) : null}
                <span className="text-muted/80">Local only</span>
              </div>
            </div>
          </div>
        )}
      </header>

      <nav
        aria-label="Team scouting sections"
        className="-mx-3 mt-3 overflow-x-auto border-b border-border-subtle px-3 sm:mx-0 sm:px-0"
      >
        <div role="tablist" aria-label="Team scouting tabs" className="flex gap-1">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isCurrent = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isCurrent}
                onClick={() => setActiveTab(tab.id)}
                className={`relative inline-flex min-h-[44px] shrink-0 items-center gap-2 whitespace-nowrap px-3.5 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/50 ${
                  isCurrent
                    ? 'border-b-2 border-accent text-accent'
                    : 'border-b-2 border-transparent text-muted hover:text-slate-100'
                }`}
              >
                <Icon aria-hidden="true" className="h-4 w-4" />
                {tab.label}
                {tab.id === 'matches' && matches.length > 0 ? (
                  <span className="rounded bg-surface-raised px-1.5 py-0.5 text-[11px] font-semibold text-slate-300 tabular-nums">
                    {matches.length}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </nav>

      <main className="mt-5">
        {activeTab === 'roster' ? (
          <RosterTab
            team={team}
            players={players}
            heroStats={heroStats}
            matches={matches}
            matchPicks={matchPicks}
          />
        ) : null}

        {activeTab === 'matches' ? (
          <MatchLogTab
            team={team}
            players={players}
            matches={matches}
            matchPicks={matchPicks}
          />
        ) : null}

        {activeTab === 'analytics' ? (
          <Suspense fallback={<AnalyticsFallback />}>
            <AnalyticsTab
              team={team}
              players={players}
              heroStats={heroStats}
              matches={matches}
              matchPicks={matchPicks}
              summary={summary}
            />
          </Suspense>
        ) : null}

        {activeTab === 'notes' ? (
          <NotesBansTab
            team={team}
            players={players}
            heroStats={heroStats}
            matches={matches}
            matchPicks={matchPicks}
            summary={summary}
          />
        ) : null}

        {activeTab === 'share' ? <ShareTab team={team} /> : null}
      </main>
    </div>
  );
}

export default TeamPage;
