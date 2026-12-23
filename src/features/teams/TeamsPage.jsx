import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Swords,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { db } from '../../db/schema.js';
import { repo } from '../../db/repository.js';

function formatTeamMeta(playerCount, matchCount) {
  const pLabel = playerCount === 1 ? '1 player' : `${playerCount} players`;
  const mLabel = matchCount === 1 ? '1 match' : `${matchCount} matches`;
  return { pLabel, mLabel };
}

function getTeamBadge(team) {
  if (team.syncState === 'revoked') {
    return {
      label: 'Disconnected',
      className: 'border-rose-400/35 bg-rose-500/10 text-rose-300',
      dotClass: 'bg-rose-400',
    };
  }
  switch (team.shareMode) {
    case 'cloud_private':
      return {
        label: 'Cloud',
        className: 'border-cyan-400/35 bg-cyan-500/10 text-cyan-300',
        dotClass: 'bg-cyan-400',
      };
    case 'link_viewer':
      return {
        label: 'Link · View',
        className: 'border-sky-400/35 bg-sky-500/10 text-sky-300',
        dotClass: 'bg-sky-400',
      };
    case 'link_editor':
      return {
        label: 'Link · Edit',
        className: 'border-emerald-400/35 bg-emerald-500/10 text-emerald-300',
        dotClass: 'bg-emerald-400',
      };
    default:
      return {
        label: 'Local',
        className: 'border-border-subtle bg-canvas text-muted',
        dotClass: 'bg-slate-400',
      };
  }
}

export function TeamsPage({
  onOpenTeam,
  onOpenDraft,
  onOpenSettings,
  updateAvailable = false,
  onApplyUpdate,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [isNewOpen, setIsNewOpen] = useState(false);
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [region, setRegion] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const [importState, setImportState] = useState(null);
  const [pendingRawJson, setPendingRawJson] = useState(null);
  const [isImporting, setIsImporting] = useState(false);

  const fileInputRef = useRef(null);
  const nameInputRef = useRef(null);

  const snapshot = useLiveQuery(
    () =>
      db.transaction('r', db.teams, db.players, db.matches, async () => {
        const [teams, players, matches] = await Promise.all([
          db.teams.toArray(),
          db.players.toArray(),
          db.matches.toArray(),
        ]);

        const activeTeams = teams
          .filter((t) => t.deletedAt == null)
          .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0));

        const playerCounts = new Map();
        for (const p of players) {
          if (p.deletedAt != null) continue;
          playerCounts.set(p.teamId, (playerCounts.get(p.teamId) ?? 0) + 1);
        }

        const matchCounts = new Map();
        for (const m of matches) {
          if (m.deletedAt != null) continue;
          matchCounts.set(m.teamId, (matchCounts.get(m.teamId) ?? 0) + 1);
        }

        return { teams: activeTeams, playerCounts, matchCounts };
      }),
    [],
  );

  useEffect(() => {
    if (!isNewOpen) return undefined;
    nameInputRef.current?.focus();
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsNewOpen(false);
        setFormError('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isNewOpen]);

  const teams = snapshot?.teams ?? [];
  const playerCounts = snapshot?.playerCounts;
  const matchCounts = snapshot?.matchCounts;
  const isLoading = snapshot === undefined;

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const filteredTeams = trimmedQuery
    ? teams.filter((team) => {
        const haystack = `${team.name} ${team.tag ?? ''} ${team.region ?? ''}`.toLowerCase();
        return haystack.includes(trimmedQuery);
      })
    : teams;

  function openNewTeamPanel() {
    setFormError('');
    setIsNewOpen(true);
  }

  function closeNewTeamPanel() {
    setIsNewOpen(false);
    setFormError('');
  }

  async function handleCreateTeam(e) {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setFormError('Team name is required.');
      nameInputRef.current?.focus();
      return;
    }

    setIsSaving(true);
    setFormError('');
    try {
      const created = await repo.createTeam({
        name: cleanName,
        tag: tag.trim(),
        region: region.trim(),
        notes,
      });
      setName('');
      setTag('');
      setRegion('');
      setNotes('');
      setIsNewOpen(false);
      onOpenTeam?.(created.id);
    } catch (err) {
      setFormError(err?.message || 'Failed to create team.');
    } finally {
      setIsSaving(false);
    }
  }

  function triggerImportPicker() {
    fileInputRef.current?.click();
  }

  async function runImport(rawJson, force = false) {
    setIsImporting(true);
    try {
      const result = await repo.importBackupData(rawJson, { force });
      if (!result.ok) {
        setImportState({ type: 'error', message: result.error || 'Backup validation failed.' });
        setPendingRawJson(null);
        return;
      }
      const { inserted, updated, skippedOlder } = result.counts;
      setImportState({ type: 'success', counts: { inserted, updated, skippedOlder }, forced: force });
      setPendingRawJson(skippedOlder > 0 && !force ? rawJson : null);
    } catch (err) {
      setImportState({ type: 'error', message: err?.message || 'Failed to import backup JSON.' });
      setPendingRawJson(null);
    } finally {
      setIsImporting(false);
    }
  }

  async function handleImportFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const rawJson = await file.text();
      await runImport(rawJson, false);
    } catch (err) {
      setImportState({ type: 'error', message: err?.message || 'Could not read selected file.' });
      setPendingRawJson(null);
    }
  }

  function dismissImportFeedback() {
    setImportState(null);
    setPendingRawJson(null);
  }

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-4 py-5 pb-safe sm:px-6 sm:py-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-50 sm:text-2xl">
            Enemy Teams
          </h1>
          <p className="mt-0.5 text-sm text-muted">
            Offline scouting boards and live ban/pick pools.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {updateAvailable && onApplyUpdate ? (
            <button
              type="button"
              onClick={onApplyUpdate}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-accent/40 bg-accent/15 px-3 py-1.5 text-xs font-semibold text-accent transition-colors hover:bg-accent/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            >
              <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
              <span>Update available · Reload</span>
            </button>
          ) : null}

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="sr-only"
            aria-label="Import backup JSON file"
          />

          <button
            type="button"
            onClick={triggerImportPicker}
            disabled={isImporting}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-border-subtle bg-surface px-3.5 py-2 text-sm font-medium text-slate-200 transition-colors hover:border-slate-500 hover:bg-surface-raised disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <Upload aria-hidden="true" className="h-4 w-4 text-muted" />
            <span>{isImporting ? 'Importing...' : 'Import JSON'}</span>
          </button>

          <button
            type="button"
            onClick={openNewTeamPanel}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-cyan-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            <span>New Team</span>
          </button>
        </div>
      </div>

      {importState ? (
        <div
          role={importState.type === 'error' ? 'alert' : 'status'}
          className={`flex flex-col gap-2 rounded-xl border px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between ${
            importState.type === 'error'
              ? 'border-loss/40 bg-loss/10 text-rose-200'
              : 'border-win/35 bg-win/10 text-emerald-100'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {importState.type === 'error' ? (
              <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-loss" />
            ) : (
              <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-win" />
            )}
            <div className="tabular-nums">
              {importState.type === 'error' ? (
                <span>{importState.message}</span>
              ) : (
                <span>
                  Backup imported: <strong>{importState.counts.inserted}</strong> inserted,{' '}
                  <strong>{importState.counts.updated}</strong> updated,{' '}
                  <strong>{importState.counts.skippedOlder}</strong> skipped (older).
                </span>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {pendingRawJson ? (
              <button
                type="button"
                disabled={isImporting}
                onClick={() => runImport(pendingRawJson, true)}
                className="inline-flex min-h-[36px] items-center rounded-lg border border-pick/45 bg-pick/15 px-3 py-1.5 text-xs font-semibold text-pick transition-colors hover:bg-pick/25 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-pick/60"
              >
                Force overwrite
              </button>
            ) : null}
            <button
              type="button"
              onClick={dismissImportFeedback}
              aria-label="Dismiss import message"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : null}

      {isNewOpen ? (
        <section
          role="dialog"
          aria-modal="false"
          aria-labelledby="new-team-heading"
          className="rounded-xl border border-accent/35 bg-surface p-4 shadow-lg shadow-black/30 sm:p-5"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 id="new-team-heading" className="text-base font-semibold text-slate-50">
              Add Enemy Team
            </h2>
            <button
              type="button"
              onClick={closeNewTeamPanel}
              aria-label="Close new team form"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-raised hover:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={handleCreateTeam} className="mt-4 grid gap-3 sm:grid-cols-6">
            <label className="flex flex-col gap-1 text-xs font-medium text-slate-300 sm:col-span-3">
              <span>
                Team name <span className="text-loss">*</span>
              </span>
              <input
                ref={nameInputRef}
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. ONIC Esports"
                className="min-h-[42px] rounded-lg border border-border-subtle bg-canvas px-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs font-medium text-slate-300 sm:col-span-1">
              <span>Tag</span>
              <input
                type="text"
                value={tag}
                onChange={(e) => setTag(e.target.value)}
                placeholder="ONIC"
                maxLength={12}
                className="min-h-[42px] rounded-lg border border-border-subtle bg-canvas px-3 text-sm uppercase text-slate-100 placeholder:normal-case placeholder:text-slate-500 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs font-medium text-slate-300 sm:col-span-2">
              <span>Region</span>
              <input
                type="text"
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                placeholder="e.g. ID, PH, MY"
                maxLength={24}
                className="min-h-[42px] rounded-lg border border-border-subtle bg-canvas px-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs font-medium text-slate-300 sm:col-span-6">
              <span>Notes</span>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Draft tendencies, comfort flexes, priority bans..."
                className="rounded-lg border border-border-subtle bg-canvas px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
              />
            </label>

            {formError ? (
              <p role="alert" className="text-xs font-medium text-loss sm:col-span-6">
                {formError}
              </p>
            ) : null}

            <div className="flex items-center justify-end gap-2 pt-1 sm:col-span-6">
              <button
                type="button"
                onClick={closeNewTeamPanel}
                className="inline-flex min-h-[40px] items-center rounded-lg border border-border-subtle bg-canvas px-4 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-surface-raised hover:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex min-h-[40px] items-center rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-cyan-300 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
              >
                {isSaving ? 'Creating...' : 'Create team'}
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {teams.length > 0 ? (
        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by team name, tag, or region..."
            aria-label="Search teams"
            className="min-h-[44px] w-full rounded-xl border border-border-subtle bg-surface pl-10 pr-10 text-sm text-slate-100 placeholder:text-slate-500 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-raised hover:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      ) : null}

      {isLoading ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="h-36 rounded-xl border border-border-subtle bg-surface/60"
              aria-hidden="true"
            />
          ))}
        </div>
      ) : teams.length === 0 ? (
        <section className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border-subtle bg-surface/70 px-6 py-14 text-center">
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-accent/30 bg-accent/10 text-accent">
            <Shield aria-hidden="true" className="h-6 w-6" />
          </span>
          <h2 className="mt-4 text-lg font-semibold text-slate-50">No enemy teams yet</h2>
          <p className="mt-1.5 max-w-md text-sm text-muted">
            Add an opponent to build player hero pools, log scrims and VODs, and open Live Draft offline.
          </p>
          <button
            type="button"
            onClick={openNewTeamPanel}
            className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-cyan-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            <span>Add first enemy team</span>
          </button>
        </section>
      ) : filteredTeams.length === 0 ? (
        <section className="flex flex-col items-center justify-center rounded-xl border border-border-subtle bg-surface px-6 py-10 text-center">
          <p className="text-sm text-slate-200">
            No teams match <span className="font-semibold text-slate-50">“{searchQuery.trim()}”</span>.
          </p>
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="mt-3 inline-flex min-h-[40px] items-center rounded-lg border border-border-subtle bg-canvas px-4 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-surface-raised focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            Clear search
          </button>
        </section>
      ) : (
        <section
          aria-label="Scouted enemy teams"
          className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3"
        >
          {filteredTeams.map((team) => {
            const pCount = playerCounts?.get(team.id) ?? 0;
            const mCount = matchCounts?.get(team.id) ?? 0;
            const { pLabel, mLabel } = formatTeamMeta(pCount, mCount);
            const badge = getTeamBadge(team);
            const monogram = (team.tag || team.name || 'TM').slice(0, 4).toUpperCase();
            return (
              <article
                key={team.id}
                className="group broadcast-bevel flex flex-col overflow-hidden rounded-lg border border-border-subtle bg-surface transition-colors hover:border-slate-500/80"
              >
                <button
                  type="button"
                  onClick={() => onOpenTeam?.(team.id)}
                  className="flex flex-1 flex-col gap-3 p-4 text-left transition-colors hover:bg-surface-raised/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/60"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        aria-hidden="true"
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-border-subtle bg-canvas font-condensed text-base font-bold tracking-wider text-accent"
                      >
                        {monogram}
                      </span>
                      <div className="min-w-0">
                        <h2 className="truncate font-display text-lg font-bold tracking-tight text-slate-50">
                          {team.name}
                        </h2>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          {team.region ? (
                            <span className="text-[11px] font-semibold tracking-wider text-muted uppercase">
                              {team.region}
                            </span>
                          ) : null}
                          <span
                            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${badge.className}`}
                          >
                            <span
                              aria-hidden="true"
                              className={`h-1.5 w-1.5 rounded-full ${badge.dotClass}`}
                            />
                            {badge.label}
                          </span>
                        </div>
                      </div>
                    </div>
                    <ChevronRight
                      aria-hidden="true"
                      className="mt-1 h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-slate-200"
                    />
                  </div>

                  <div className="mt-auto flex items-center gap-4 border-t border-border-subtle/60 pt-2.5 text-xs text-muted tabular-nums">
                    <span className="inline-flex items-center gap-1.5">
                      <Users aria-hidden="true" className="h-3.5 w-3.5 text-slate-400" />
                      <span>{pLabel}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Swords aria-hidden="true" className="h-3.5 w-3.5 text-slate-400" />
                      <span>{mLabel}</span>
                    </span>
                  </div>
                </button>

                <div className="flex items-center justify-between gap-2 border-t border-border-subtle bg-canvas/60 px-3 py-2">
                  <button
                    type="button"
                    onClick={() => onOpenTeam?.(team.id)}
                    className="inline-flex min-h-[38px] items-center rounded-md px-2.5 text-xs font-semibold text-slate-300 transition-colors hover:bg-surface-raised hover:text-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                  >
                    Open board
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenDraft?.(team.id);
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-pick px-3.5 font-display text-xs font-bold tracking-wider text-slate-950 uppercase transition-colors hover:bg-amber-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-pick/70 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
                  >
                    <Swords aria-hidden="true" className="h-3.5 w-3.5" />
                    <span>Live Draft</span>
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {onOpenSettings ? (
        <div className="mt-auto pt-2 text-right">
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-muted transition-colors hover:bg-surface hover:text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <Settings aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Backups & roster settings</span>
          </button>
        </div>
      ) : null}
    </main>
  );
}

export default TeamsPage;
