import { useMemo, useState } from 'react';
import { Check, Edit3, Info, Plus, Trash2, X } from 'lucide-react';
import { repo } from '../../db/repository.js';
import { LANES } from '../../domain/types.js';
import { getHeroDisplay } from '../../data/heroes.js';
import { HeroBadge } from '../../components/HeroBadge.jsx';
import { HeroAutocomplete } from '../../components/HeroAutocomplete.jsx';

function toDateInputValue(isoString) {
  if (!isoString) {
    return new Date().toISOString().slice(0, 10);
  }
  const str = String(isoString);
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }
  const parsed = Date.parse(str);
  if (Number.isFinite(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

function fromDateInputValue(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return new Date().toISOString();
  }
  return `${dateStr}T12:00:00.000Z`;
}

function formatShortDate(isoString) {
  const datePart = toDateInputValue(isoString);
  const [year, month, day] = datePart.split('-').map(Number);
  if (!year || !month || !day) return datePart;
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function parseOptionalInt(raw) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.floor(num);
}

function BanChipEditor({ label, heroIds, onChange, placeholder }) {
  function handleAdd(hero) {
    if (!hero?.id || heroIds.includes(hero.id)) return;
    onChange([...heroIds, hero.id]);
  }

  function handleRemove(heroId) {
    onChange(heroIds.filter((id) => id !== heroId));
  }

  return (
    <div className="space-y-2">
      <span className="block text-xs font-medium text-muted">{label}</span>
      <HeroAutocomplete
        excludedIds={heroIds}
        placeholder={placeholder}
        onSelect={handleAdd}
      />
      {heroIds.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {heroIds.map((heroId) => {
            const hero = getHeroDisplay(heroId);
            return (
              <span
                key={heroId}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-raised py-1 pl-1 pr-1.5 text-xs font-medium text-slate-100"
              >
                <HeroBadge heroId={heroId} size="sm" />
                <span>{hero.name}</span>
                <button
                  type="button"
                  onClick={() => handleRemove(heroId)}
                  aria-label={`Remove ${hero.name} ban`}
                  className="inline-flex h-6 w-6 items-center justify-center rounded text-muted hover:bg-white/10 hover:text-loss focus:outline-none focus-visible:ring-2 focus-visible:ring-loss/50"
                >
                  <X aria-hidden="true" className="h-3.5 w-3.5" />
                </button>
              </span>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function MatchForm({ team, orderedPlayers, initialMatch, initialPicks, onDone }) {
  const isEditing = initialMatch != null;
  const [playedDate, setPlayedDate] = useState(
    toDateInputValue(initialMatch?.playedAt),
  );
  const [opponentLabel, setOpponentLabel] = useState(initialMatch?.opponentLabel ?? '');
  const [result, setResult] = useState(initialMatch?.result ?? 'loss');
  const [side, setSide] = useState(initialMatch?.side ?? 'unknown');
  const [scoutedBans, setScoutedBans] = useState(initialMatch?.scoutedBans ?? []);
  const [opponentBans, setOpponentBans] = useState(initialMatch?.opponentBans ?? []);
  const [notes, setNotes] = useState(initialMatch?.notes ?? '');

  const [pickRows, setPickRows] = useState(() => {
    const byPlayer = new Map();
    for (const pick of initialPicks ?? []) {
      byPlayer.set(pick.playerId, pick);
    }
    return orderedPlayers.map((player) => {
      const existing = byPlayer.get(player.id);
      return {
        pickId: existing?.id ?? null,
        playerId: player.id,
        ign: player.ign,
        lane: player.lane,
        heroId: existing?.heroId ?? '',
        kills: existing?.kills != null ? String(existing.kills) : '',
        deaths: existing?.deaths != null ? String(existing.deaths) : '',
        assists: existing?.assists != null ? String(existing.assists) : '',
        notes: existing?.notes ?? '',
      };
    });
  });

  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  function updatePickRow(playerId, patch) {
    setPickRows((rows) =>
      rows.map((row) => (row.playerId === playerId ? { ...row, ...patch } : row)),
    );
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const matchInput = {
        ...(isEditing ? { id: initialMatch.id } : {}),
        teamId: team.id,
        playedAt: fromDateInputValue(playedDate),
        opponentLabel: opponentLabel.trim(),
        result,
        side,
        scoutedBans,
        opponentBans,
        notes: notes.trim(),
      };
      const picksInput = pickRows
        .filter((row) => Boolean(row.heroId))
        .map((row) => ({
          ...(row.pickId ? { id: row.pickId } : {}),
          playerId: row.playerId,
          heroId: row.heroId,
          kills: parseOptionalInt(row.kills),
          deaths: parseOptionalInt(row.deaths),
          assists: parseOptionalInt(row.assists),
          notes: row.notes.trim(),
        }));
      await repo.saveMatchWithPicks(matchInput, picksInput);
      onDone?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save match.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-4 rounded-xl border border-accent/35 bg-surface-raised p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-100">
          {isEditing ? 'Edit Match' : 'Log Match'}
        </h3>
        <button
          type="button"
          onClick={onDone}
          aria-label="Close match form"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted hover:bg-white/5 hover:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
        <label className="flex flex-col gap-1 sm:col-span-3">
          <span className="text-xs font-medium text-muted">Date</span>
          <input
            type="date"
            value={playedDate}
            onChange={(e) => setPlayedDate(e.target.value)}
            className="min-h-[42px] rounded-lg border border-border-subtle bg-surface px-3 text-sm text-slate-100 tabular-nums focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          />
        </label>

        <label className="flex flex-col gap-1 sm:col-span-4">
          <span className="text-xs font-medium text-muted">Opponent label</span>
          <input
            type="text"
            value={opponentLabel}
            onChange={(e) => setOpponentLabel(e.target.value)}
            placeholder="e.g. Us (Scrim) or Team Liquid"
            className="min-h-[42px] rounded-lg border border-border-subtle bg-surface px-3 text-sm text-slate-100 placeholder:text-muted/70 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          />
        </label>

        <div className="flex flex-col gap-1 sm:col-span-3">
          <span className="text-xs font-medium text-muted">{team.name} Result</span>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setResult('win')}
              className={`min-h-[42px] rounded-lg border text-xs font-bold uppercase tracking-wide transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-win/60 ${
                result === 'win'
                  ? 'border-win bg-win/20 text-win'
                  : 'border-border-subtle bg-surface text-muted hover:text-slate-100'
              }`}
            >
              Win
            </button>
            <button
              type="button"
              onClick={() => setResult('loss')}
              className={`min-h-[42px] rounded-lg border text-xs font-bold uppercase tracking-wide transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-loss/60 ${
                result === 'loss'
                  ? 'border-loss bg-loss/20 text-loss'
                  : 'border-border-subtle bg-surface text-muted hover:text-slate-100'
              }`}
            >
              Loss
            </button>
          </div>
        </div>

        <label className="flex flex-col gap-1 sm:col-span-2">
          <span className="text-xs font-medium text-muted">Side</span>
          <select
            value={side}
            onChange={(e) => setSide(e.target.value)}
            className="min-h-[42px] rounded-lg border border-border-subtle bg-surface px-2.5 text-sm text-slate-100 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          >
            <option value="unknown">Unknown</option>
            <option value="blue">Blue</option>
            <option value="red">Red</option>
          </select>
        </label>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <BanChipEditor
          label={`Banned by ${team.name} (scouted bans)`}
          heroIds={scoutedBans}
          onChange={setScoutedBans}
          placeholder="Add hero banned by them..."
        />
        <BanChipEditor
          label={`Banned against ${team.name} (opponent bans)`}
          heroIds={opponentBans}
          onChange={setOpponentBans}
          placeholder="Add hero banned vs them..."
        />
      </div>

      <div className="space-y-2">
        <span className="block text-xs font-semibold text-slate-200">
          {team.name} Player Picks
        </span>
        {pickRows.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border-subtle bg-surface px-3 py-2.5 text-xs text-muted">
            Add players on the Roster tab first to attach individual picks and K/D/A to matches.
          </p>
        ) : (
          <div className="space-y-2">
            {pickRows.map((row) => {
              const chosenHero = row.heroId ? getHeroDisplay(row.heroId) : null;
              return (
                <div
                  key={row.playerId}
                  className="grid grid-cols-1 gap-2 rounded-lg border border-border-subtle bg-surface p-2.5 sm:grid-cols-12 sm:items-center"
                >
                  <div className="flex items-center gap-2 sm:col-span-3">
                    <span className="rounded border border-border-subtle bg-surface-raised px-1.5 py-0.5 text-[10px] font-bold uppercase text-muted">
                      {row.lane}
                    </span>
                    <span className="truncate text-sm font-semibold text-slate-100">{row.ign}</span>
                  </div>

                  <div className="sm:col-span-4">
                    {chosenHero ? (
                      <div className="flex min-h-[40px] items-center gap-2 rounded-lg border border-accent/35 bg-surface-raised px-2">
                        <HeroBadge heroId={row.heroId} size="sm" />
                        <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-100">
                          {chosenHero.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => updatePickRow(row.playerId, { heroId: '' })}
                          aria-label={`Clear pick for ${row.ign}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded text-muted hover:text-slate-100"
                        >
                          <X aria-hidden="true" className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <HeroAutocomplete
                        placeholder="Pick hero..."
                        onSelect={(hero) => updatePickRow(row.playerId, { heroId: hero.id })}
                      />
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 sm:col-span-3">
                    <input
                      type="number"
                      min="0"
                      inputMode="numeric"
                      aria-label={`${row.ign} kills`}
                      value={row.kills}
                      onChange={(e) => updatePickRow(row.playerId, { kills: e.target.value })}
                      placeholder="K"
                      className="min-h-[40px] rounded-lg border border-border-subtle bg-surface-raised px-2 text-center text-xs text-slate-100 tabular-nums placeholder:text-muted/70 focus:border-accent focus:outline-none"
                    />
                    <input
                      type="number"
                      min="0"
                      inputMode="numeric"
                      aria-label={`${row.ign} deaths`}
                      value={row.deaths}
                      onChange={(e) => updatePickRow(row.playerId, { deaths: e.target.value })}
                      placeholder="D"
                      className="min-h-[40px] rounded-lg border border-border-subtle bg-surface-raised px-2 text-center text-xs text-slate-100 tabular-nums placeholder:text-muted/70 focus:border-accent focus:outline-none"
                    />
                    <input
                      type="number"
                      min="0"
                      inputMode="numeric"
                      aria-label={`${row.ign} assists`}
                      value={row.assists}
                      onChange={(e) => updatePickRow(row.playerId, { assists: e.target.value })}
                      placeholder="A"
                      className="min-h-[40px] rounded-lg border border-border-subtle bg-surface-raised px-2 text-center text-xs text-slate-100 tabular-nums placeholder:text-muted/70 focus:border-accent focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <input
                      type="text"
                      aria-label={`${row.ign} pick note`}
                      value={row.notes}
                      onChange={(e) => updatePickRow(row.playerId, { notes: e.target.value })}
                      placeholder="Note"
                      className="min-h-[40px] w-full rounded-lg border border-border-subtle bg-surface-raised px-2.5 text-xs text-slate-100 placeholder:text-muted/70 focus:border-accent focus:outline-none"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-xs font-medium text-muted">Match notes (optional)</span>
        <textarea
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Draft flow, early turtle setup, key win condition..."
          className="rounded-lg border border-border-subtle bg-surface px-3 py-2 text-sm text-slate-100 placeholder:text-muted/70 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        />
      </label>

      {error ? <p className="text-xs font-medium text-loss">{error}</p> : null}

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onDone}
          className="inline-flex min-h-[40px] items-center rounded-lg border border-border-subtle bg-surface px-3.5 text-sm font-medium text-slate-200 hover:bg-white/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-accent px-4 text-sm font-semibold text-canvas hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
        >
          <Check aria-hidden="true" className="h-4 w-4" />
          {saving ? 'Saving...' : isEditing ? 'Update Match' : 'Save Match'}
        </button>
      </div>
    </form>
  );
}

export function MatchLogTab({ team, players, matches, matchPicks, readOnly = false }) {
  const [formState, setFormState] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [deletingId, setDeletingId] = useState(null);

  const orderedPlayers = useMemo(() => {
    const laneRank = new Map(LANES.map((lane, index) => [lane, index]));
    return [...players].sort((a, b) => {
      const la = laneRank.get(a.lane) ?? 99;
      const lb = laneRank.get(b.lane) ?? 99;
      if (la !== lb) return la - lb;
      return (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.ign.localeCompare(b.ign);
    });
  }, [players]);

  const playerMap = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);

  const picksByMatch = useMemo(() => {
    const map = new Map();
    for (const pick of matchPicks) {
      const list = map.get(pick.matchId) ?? [];
      list.push(pick);
      map.set(pick.matchId, list);
    }
    return map;
  }, [matchPicks]);

  const sortedMatches = useMemo(() => {
    return [...matches].sort((a, b) => {
      const diff = (Date.parse(b.playedAt) || 0) - (Date.parse(a.playedAt) || 0);
      if (diff !== 0) return diff;
      return (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0);
    });
  }, [matches]);

  async function handleDelete(matchId) {
    setDeletingId(matchId);
    setDeleteError('');
    try {
      await repo.softDeleteMatch(matchId);
      setConfirmDeleteId(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Failed to delete match.');
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2.5 rounded-xl border border-accent/35 bg-accent/10 px-3.5 py-2.5 text-xs text-slate-100">
        <Info aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
        <p>
          Match result &amp; bans are from <strong>{team.name}&apos;s perspective</strong> — mark{' '}
          <strong className="text-win">Win</strong> if {team.name} won, and{' '}
          <strong className="text-loss">Loss</strong> if {team.name} lost.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-100">Match History</h2>
          <p className="text-xs text-muted">
            Logged picks automatically feed hero win rates and pick rates on the Roster tab.
          </p>
        </div>
        {!readOnly && !formState ? (
          <button
            type="button"
            onClick={() => setFormState({ mode: 'create', match: null })}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-accent px-3.5 text-sm font-semibold text-canvas hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            Log Match
          </button>
        ) : null}
      </div>

      {deleteError ? <p className="text-xs font-medium text-loss">{deleteError}</p> : null}

      {!readOnly && formState ? (
        <MatchForm
          key={formState.match?.id ?? 'new'}
          team={team}
          orderedPlayers={orderedPlayers}
          initialMatch={formState.match}
          initialPicks={formState.match ? (picksByMatch.get(formState.match.id) ?? []) : []}
          onDone={() => setFormState(null)}
        />
      ) : null}

      {sortedMatches.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border-subtle bg-surface p-8 text-center">
          <p className="text-sm font-semibold text-slate-100">No matches logged yet</p>
          <p className="mt-1 text-xs text-muted">
            {readOnly
              ? 'No scrims or VOD reviews have been recorded for this team yet.'
              : 'Record scrims or VOD reviews to track bans, picks, and win rates over time.'}
          </p>
          {!readOnly && !formState ? (
            <button
              type="button"
              onClick={() => setFormState({ mode: 'create', match: null })}
              className="mt-4 inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-accent px-4 text-sm font-semibold text-canvas hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
              Log first match
            </button>
          ) : null}
        </div>
      ) : (
        <div className="space-y-3">
          {sortedMatches.map((match) => {
            const picks = picksByMatch.get(match.id) ?? [];
            const isWin = match.result === 'win';
            const sideClass =
              match.side === 'blue'
                ? 'border-sky-400/40 bg-sky-500/10 text-sky-200'
                : match.side === 'red'
                  ? 'border-rose-400/40 bg-rose-500/10 text-rose-200'
                  : 'border-border-subtle bg-surface-raised text-muted';

            return (
              <article
                key={match.id}
                className="space-y-3 rounded-xl border border-border-subtle bg-surface p-3.5 sm:p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-md border px-2 py-0.5 text-xs font-bold uppercase tracking-wide ${
                        isWin
                          ? 'border-win/45 bg-win/15 text-win'
                          : 'border-loss/45 bg-loss/15 text-loss'
                      }`}
                    >
                      {isWin ? 'Win' : 'Loss'}
                    </span>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold capitalize ${sideClass}`}
                    >
                      {match.side === 'unknown' ? 'Side ?' : `${match.side} side`}
                    </span>
                    <span className="text-sm font-semibold text-slate-100">
                      vs {match.opponentLabel || 'Unknown Opponent'}
                    </span>
                    <time className="text-xs text-muted tabular-nums">
                      {formatShortDate(match.playedAt)}
                    </time>
                  </div>

                  {!readOnly ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setFormState({ mode: 'edit', match })}
                        aria-label="Edit match"
                        className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-border-subtle bg-surface-raised text-muted hover:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                      >
                        <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
                      </button>

                      {confirmDeleteId === match.id ? (
                        <div className="flex items-center gap-1 rounded-lg border border-loss/40 bg-loss/10 px-1.5 py-0.5">
                          <button
                            type="button"
                            disabled={deletingId === match.id}
                            onClick={() => handleDelete(match.id)}
                            className="inline-flex min-h-[34px] items-center rounded px-2 text-xs font-semibold text-loss hover:bg-loss/20"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            aria-label="Cancel delete match"
                            className="inline-flex h-[34px] w-[30px] items-center justify-center rounded text-muted hover:text-slate-100"
                          >
                            <X aria-hidden="true" className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(match.id)}
                          aria-label="Delete match"
                          className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-border-subtle bg-surface-raised text-muted hover:border-loss/50 hover:text-loss focus:outline-none focus-visible:ring-2 focus-visible:ring-loss/40"
                        >
                          <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ) : null}
                </div>

                {picks.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {picks.map((pick) => {
                      const hero = getHeroDisplay(pick.heroId);
                      const player = playerMap.get(pick.playerId);
                      const hasKda =
                        pick.kills != null || pick.deaths != null || pick.assists != null;
                      return (
                        <div
                          key={pick.id}
                          className="inline-flex items-center gap-2 rounded-lg border border-border-subtle bg-surface-raised px-2 py-1"
                        >
                          <HeroBadge heroId={pick.heroId} size="sm" />
                          <div className="leading-tight">
                            <div className="text-xs font-semibold text-slate-100">{hero.name}</div>
                            <div className="text-[11px] text-muted tabular-nums">
                              {player ? player.ign : 'Player'}
                              {hasKda
                                ? ` · ${pick.kills ?? 0}/${pick.deaths ?? 0}/${pick.assists ?? 0}`
                                : ''}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : null}

                {match.scoutedBans?.length > 0 || match.opponentBans?.length > 0 ? (
                  <div className="flex flex-wrap gap-x-5 gap-y-2 border-t border-border-subtle pt-2.5 text-xs">
                    {match.scoutedBans?.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-muted">Their bans:</span>
                        {match.scoutedBans.map((heroId) => (
                          <HeroBadge key={heroId} heroId={heroId} size="sm" showTitle />
                        ))}
                      </div>
                    ) : null}
                    {match.opponentBans?.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-muted">Vs them bans:</span>
                        {match.opponentBans.map((heroId) => (
                          <HeroBadge key={heroId} heroId={heroId} size="sm" showTitle />
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {match.notes ? (
                  <p className="border-t border-border-subtle pt-2 text-xs leading-relaxed text-slate-300">
                    {match.notes}
                  </p>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default MatchLogTab;
