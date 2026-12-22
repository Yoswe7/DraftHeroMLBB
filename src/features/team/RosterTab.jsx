import { useMemo, useState } from 'react';
import { Check, Edit3, Plus, Trash2, UserPlus, X } from 'lucide-react';
import { repo } from '../../db/repository.js';
import { computePlayerHeroPool } from '../../domain/stats.js';
import { COMFORT_TIERS, LANES } from '../../domain/types.js';
import { getHeroDisplay } from '../../data/heroes.js';
import { HeroBadge } from '../../components/HeroBadge.jsx';
import { HeroAutocomplete } from '../../components/HeroAutocomplete.jsx';

const LANE_BADGE_CLASSES = {
  EXP: 'border-orange-400/35 bg-orange-500/10 text-orange-200',
  Jungle: 'border-violet-400/35 bg-violet-500/10 text-violet-200',
  Mid: 'border-indigo-400/35 bg-indigo-500/10 text-indigo-200',
  Gold: 'border-amber-400/35 bg-amber-500/10 text-amber-200',
  Roam: 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200',
  Sub: 'border-slate-500/35 bg-slate-500/10 text-slate-300',
};

const COMFORT_META = {
  signature: { label: 'Signature', className: 'border-pick/40 bg-pick/15 text-pick' },
  comfort: { label: 'Comfort', className: 'border-accent/40 bg-accent/15 text-accent' },
  pocket: { label: 'Pocket', className: 'border-violet-400/40 bg-violet-500/15 text-violet-200' },
};

function formatPct(value) {
  if (value == null || !Number.isFinite(value)) return '—';
  return `${Math.round(value * 100)}%`;
}

function parseOptionalInt(raw) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.floor(num);
}

function parseNonNegInt(raw) {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.floor(num);
}

function AddPlayerForm({ teamId, onClose }) {
  const [ign, setIgn] = useState('');
  const [lane, setLane] = useState('EXP');
  const [override, setOverride] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (!ign.trim()) {
      setError('Player IGN is required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await repo.savePlayer({
        teamId,
        ign: ign.trim(),
        lane,
        totalGamesOverride: parseOptionalInt(override),
        notes: notes.trim(),
      });
      setIgn('');
      setOverride('');
      setNotes('');
      onClose?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save player.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-3 rounded-xl border border-accent/35 bg-surface-raised p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-100">Add Player</h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close add player form"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted hover:bg-white/5 hover:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
        <label className="flex flex-col gap-1 sm:col-span-5">
          <span className="text-xs font-medium text-muted">IGN</span>
          <input
            type="text"
            autoFocus
            value={ign}
            onChange={(e) => setIgn(e.target.value)}
            placeholder="e.g. Kairi"
            className="min-h-[42px] rounded-lg border border-border-subtle bg-surface px-3 text-sm text-slate-100 placeholder:text-muted/70 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          />
        </label>

        <label className="flex flex-col gap-1 sm:col-span-3">
          <span className="text-xs font-medium text-muted">Lane</span>
          <select
            value={lane}
            onChange={(e) => setLane(e.target.value)}
            className="min-h-[42px] rounded-lg border border-border-subtle bg-surface px-3 text-sm text-slate-100 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          >
            {LANES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 sm:col-span-4">
          <span className="text-xs font-medium text-muted">Total games override (optional)</span>
          <input
            type="number"
            min="0"
            inputMode="numeric"
            value={override}
            onChange={(e) => setOverride(e.target.value)}
            placeholder="Leave blank to auto-sum"
            className="min-h-[42px] rounded-lg border border-border-subtle bg-surface px-3 text-sm text-slate-100 tabular-nums placeholder:text-muted/70 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          />
        </label>
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-xs font-medium text-muted">Notes (optional)</span>
        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Tendencies, invade habits, comfort flexes..."
          className="min-h-[42px] rounded-lg border border-border-subtle bg-surface px-3 text-sm text-slate-100 placeholder:text-muted/70 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        />
      </label>

      {error ? <p className="text-xs font-medium text-loss">{error}</p> : null}

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-[40px] items-center rounded-lg border border-border-subtle bg-surface px-3.5 text-sm font-medium text-slate-200 hover:bg-white/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-accent px-4 text-sm font-semibold text-canvas hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
        >
          <Plus aria-hidden="true" className="h-4 w-4" />
          {saving ? 'Adding...' : 'Add Player'}
        </button>
      </div>
    </form>
  );
}

function HeroRow({ teamId, playerId, entry, readOnly = false }) {
  const hero = getHeroDisplay(entry.heroId);
  const comfort = entry.comfortTier ? COMFORT_META[entry.comfortTier] : null;
  const [editing, setEditing] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [manualGames, setManualGames] = useState(String(entry.manualGames));
  const [manualWins, setManualWins] = useState(String(entry.manualWins));
  const [comfortTier, setComfortTier] = useState(entry.comfortTier ?? '');
  const [note, setNote] = useState(entry.note ?? '');
  const [busy, setBusy] = useState(false);
  const [rowError, setRowError] = useState('');

  function openEdit() {
    setManualGames(String(entry.manualGames));
    setManualWins(String(entry.manualWins));
    setComfortTier(entry.comfortTier ?? '');
    setNote(entry.note ?? '');
    setRowError('');
    setConfirmRemove(false);
    setEditing(true);
  }

  async function handleDelta(isWin) {
    setBusy(true);
    setRowError('');
    try {
      await repo.adjustHeroStatDelta(teamId, playerId, entry.heroId, isWin);
    } catch (err) {
      setRowError(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveEdit(event) {
    event.preventDefault();
    const games = parseNonNegInt(manualGames);
    const wins = Math.min(parseNonNegInt(manualWins), games);
    setBusy(true);
    setRowError('');
    try {
      await repo.upsertHeroStat({
        teamId,
        playerId,
        heroId: entry.heroId,
        manualGames: games,
        manualWins: wins,
        comfortTier: comfortTier || null,
        note: note.trim(),
      });
      setEditing(false);
    } catch (err) {
      setRowError(err instanceof Error ? err.message : 'Failed to save hero stat.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove() {
    if (!entry.statId) return;
    setBusy(true);
    setRowError('');
    try {
      await repo.softDeleteHeroStat(entry.statId);
      setConfirmRemove(false);
    } catch (err) {
      setRowError(err instanceof Error ? err.message : 'Failed to remove hero.');
    } finally {
      setBusy(false);
    }
  }

  if (editing && !readOnly) {
    return (
      <form
        onSubmit={handleSaveEdit}
        className="space-y-2.5 border-t border-border-subtle bg-surface-raised/60 px-3 py-3"
      >
        <div className="flex items-center gap-2">
          <HeroBadge heroId={entry.heroId} size="sm" />
          <span className="text-sm font-semibold text-slate-100">{hero.name}</span>
          {entry.loggedGames > 0 ? (
            <span className="text-xs text-muted tabular-nums">
              (+{entry.loggedWins}/{entry.loggedGames} from matches)
            </span>
          ) : null}
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-12">
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className="text-[11px] font-medium text-muted">Manual G</span>
            <input
              type="number"
              min="0"
              inputMode="numeric"
              value={manualGames}
              onChange={(e) => setManualGames(e.target.value)}
              className="min-h-[40px] rounded-lg border border-border-subtle bg-surface px-2.5 text-sm text-slate-100 tabular-nums focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            />
          </label>
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className="text-[11px] font-medium text-muted">Manual W</span>
            <input
              type="number"
              min="0"
              inputMode="numeric"
              value={manualWins}
              onChange={(e) => setManualWins(e.target.value)}
              className="min-h-[40px] rounded-lg border border-border-subtle bg-surface px-2.5 text-sm text-slate-100 tabular-nums focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            />
          </label>
          <label className="flex flex-col gap-1 col-span-2 sm:col-span-3">
            <span className="text-[11px] font-medium text-muted">Comfort</span>
            <select
              value={comfortTier}
              onChange={(e) => setComfortTier(e.target.value)}
              className="min-h-[40px] rounded-lg border border-border-subtle bg-surface px-2.5 text-sm text-slate-100 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              <option value="">None</option>
              {COMFORT_TIERS.map((tier) => (
                <option key={tier} value={tier}>
                  {COMFORT_META[tier].label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 col-span-2 sm:col-span-5">
            <span className="text-[11px] font-medium text-muted">Note</span>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Blind picks into Tank junglers"
              className="min-h-[40px] rounded-lg border border-border-subtle bg-surface px-2.5 text-sm text-slate-100 placeholder:text-muted/70 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            />
          </label>
        </div>
        {rowError ? <p className="text-xs font-medium text-loss">{rowError}</p> : null}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => setEditing(false)}
            className="inline-flex min-h-[38px] items-center rounded-lg border border-border-subtle bg-surface px-3 text-xs font-medium text-slate-200 hover:bg-white/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-accent px-3 text-xs font-semibold text-canvas hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
          >
            <Check aria-hidden="true" className="h-3.5 w-3.5" />
            Save
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="border-t border-border-subtle px-3 py-2.5 transition-colors hover:bg-white/[0.02]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <HeroBadge heroId={entry.heroId} size="md" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate text-sm font-semibold text-slate-100">{hero.name}</span>
              {comfort ? (
                <span
                  className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${comfort.className}`}
                >
                  {comfort.label}
                </span>
              ) : null}
            </div>
            {entry.note ? (
              <p className="truncate text-xs text-muted">{entry.note}</p>
            ) : entry.loggedGames > 0 && entry.manualGames > 0 ? (
              <p className="text-[11px] text-muted tabular-nums">
                Manual {entry.manualWins}/{entry.manualGames} · Log {entry.loggedWins}/{entry.loggedGames}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-3 text-right tabular-nums">
          <div className="min-w-[44px]">
            <div className="text-[10px] font-medium uppercase tracking-wide text-muted">Pick</div>
            <div className="text-sm font-semibold text-slate-100">{formatPct(entry.pickRate)}</div>
          </div>
          <div className="min-w-[46px]">
            <div className="text-[10px] font-medium uppercase tracking-wide text-muted">WR</div>
            <div
              className={`text-sm font-semibold ${
                entry.winRate == null
                  ? 'text-muted'
                  : entry.winRate >= 0.6
                    ? 'text-win'
                    : entry.winRate < 0.45
                      ? 'text-loss'
                      : 'text-slate-100'
              }`}
            >
              {formatPct(entry.winRate)}
            </div>
          </div>
          <div className="min-w-[44px]">
            <div className="text-[10px] font-medium uppercase tracking-wide text-muted">W/G</div>
            <div className="text-xs font-medium text-slate-300">
              ({entry.totalWins}/{entry.totalGames})
            </div>
          </div>
        </div>

        {!readOnly ? (
          <div className="flex w-full items-center justify-end gap-1.5 sm:w-auto">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleDelta(true)}
              aria-label={`Add win on ${hero.name}`}
              className="inline-flex min-h-[40px] min-w-[48px] items-center justify-center rounded-lg border border-win/40 bg-win/10 px-2.5 text-xs font-bold text-win transition-colors hover:bg-win/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-win/60 disabled:opacity-50"
            >
              +1W
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleDelta(false)}
              aria-label={`Add loss on ${hero.name}`}
              className="inline-flex min-h-[40px] min-w-[48px] items-center justify-center rounded-lg border border-loss/40 bg-loss/10 px-2.5 text-xs font-bold text-loss transition-colors hover:bg-loss/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-loss/60 disabled:opacity-50"
            >
              +1L
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={openEdit}
              aria-label={`Edit ${hero.name} stats`}
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-border-subtle bg-surface text-muted hover:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              <Edit3 aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
            {entry.statId ? (
              confirmRemove ? (
                <div className="flex items-center gap-1 rounded-lg border border-loss/40 bg-loss/10 px-1.5 py-0.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleRemove}
                    className="inline-flex min-h-[34px] items-center rounded px-2 text-xs font-semibold text-loss hover:bg-loss/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-loss/50"
                  >
                    Remove
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmRemove(false)}
                    aria-label="Cancel remove"
                    className="inline-flex h-[34px] w-[30px] items-center justify-center rounded text-muted hover:text-slate-100"
                  >
                    <X aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmRemove(true)}
                  aria-label={`Remove ${hero.name} manual stats`}
                  className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-border-subtle bg-surface text-muted hover:border-loss/50 hover:text-loss focus:outline-none focus-visible:ring-2 focus-visible:ring-loss/40"
                >
                  <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                </button>
              )
            ) : null}
          </div>
        ) : null}
      </div>
      {rowError ? <p className="mt-1.5 text-xs font-medium text-loss">{rowError}</p> : null}
    </div>
  );
}

function PlayerCard({ teamId, player, heroStats, matches, matchPicks, readOnly = false }) {
  const pool = useMemo(
    () => computePlayerHeroPool(player, heroStats, matches, matchPicks),
    [player, heroStats, matches, matchPicks],
  );
  const excludedIds = useMemo(() => pool.heroes.map((h) => h.heroId), [pool.heroes]);

  const [editingPlayer, setEditingPlayer] = useState(false);
  const [confirmDeletePlayer, setConfirmDeletePlayer] = useState(false);
  const [ign, setIgn] = useState(player.ign);
  const [lane, setLane] = useState(player.lane);
  const [override, setOverride] = useState(
    player.totalGamesOverride != null ? String(player.totalGamesOverride) : '',
  );
  const [notes, setNotes] = useState(player.notes ?? '');

  const [addingHero, setAddingHero] = useState(false);
  const [selectedHero, setSelectedHero] = useState(null);
  const [manualGames, setManualGames] = useState('');
  const [manualWins, setManualWins] = useState('');
  const [comfortTier, setComfortTier] = useState('comfort');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const laneClass = LANE_BADGE_CLASSES[player.lane] ?? LANE_BADGE_CLASSES.Sub;
  const overrideTooLow =
    player.totalGamesOverride != null && player.totalGamesOverride < pool.summedHeroGames;

  function openPlayerEdit() {
    setIgn(player.ign);
    setLane(player.lane);
    setOverride(player.totalGamesOverride != null ? String(player.totalGamesOverride) : '');
    setNotes(player.notes ?? '');
    setError('');
    setEditingPlayer(true);
  }

  async function handleSavePlayer(event) {
    event.preventDefault();
    if (!ign.trim()) {
      setError('Player IGN is required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await repo.savePlayer({
        id: player.id,
        teamId,
        ign: ign.trim(),
        lane,
        totalGamesOverride: parseOptionalInt(override),
        notes: notes.trim(),
      });
      setEditingPlayer(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update player.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeletePlayer() {
    setSaving(true);
    setError('');
    try {
      await repo.softDeletePlayer(player.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete player.');
      setSaving(false);
    }
  }

  async function handleAddHero(event) {
    event.preventDefault();
    if (!selectedHero?.id) {
      setError('Select a hero first.');
      return;
    }
    const games = parseNonNegInt(manualGames);
    const wins = Math.min(parseNonNegInt(manualWins), games);
    setSaving(true);
    setError('');
    try {
      await repo.upsertHeroStat({
        teamId,
        playerId: player.id,
        heroId: selectedHero.id,
        manualGames: games,
        manualWins: wins,
        comfortTier: comfortTier || null,
      });
      setSelectedHero(null);
      setManualGames('');
      setManualWins('');
      setComfortTier('comfort');
      setAddingHero(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add hero.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="overflow-hidden rounded-xl border border-border-subtle bg-surface">
      <div className="flex flex-col gap-3 p-3.5 sm:p-4">
        {editingPlayer && !readOnly ? (
          <form onSubmit={handleSavePlayer} className="space-y-3">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
              <label className="flex flex-col gap-1 sm:col-span-4">
                <span className="text-xs font-medium text-muted">IGN</span>
                <input
                  type="text"
                  autoFocus
                  value={ign}
                  onChange={(e) => setIgn(e.target.value)}
                  className="min-h-[40px] rounded-lg border border-border-subtle bg-surface-raised px-3 text-sm text-slate-100 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                />
              </label>
              <label className="flex flex-col gap-1 sm:col-span-3">
                <span className="text-xs font-medium text-muted">Lane</span>
                <select
                  value={lane}
                  onChange={(e) => setLane(e.target.value)}
                  className="min-h-[40px] rounded-lg border border-border-subtle bg-surface-raised px-3 text-sm text-slate-100 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                >
                  {LANES.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 sm:col-span-5">
                <span className="text-xs font-medium text-muted">Total games override</span>
                <input
                  type="number"
                  min="0"
                  inputMode="numeric"
                  value={override}
                  onChange={(e) => setOverride(e.target.value)}
                  placeholder="Blank = sum of logged heroes"
                  className="min-h-[40px] rounded-lg border border-border-subtle bg-surface-raised px-3 text-sm text-slate-100 tabular-nums placeholder:text-muted/70 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                />
              </label>
            </div>
            <p className="text-[11px] leading-relaxed text-muted">
              Lowers pick rate if they played unlogged heroes. Automatically capped so pick rate never
              exceeds 100%.
            </p>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-muted">Notes</span>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Playstyle, preferred matchups, draft habits..."
                className="min-h-[40px] rounded-lg border border-border-subtle bg-surface-raised px-3 text-sm text-slate-100 placeholder:text-muted/70 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setEditingPlayer(false)}
                className="inline-flex min-h-[40px] items-center rounded-lg border border-border-subtle bg-surface-raised px-3 text-sm font-medium text-slate-200 hover:bg-white/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-accent px-3.5 text-sm font-semibold text-canvas hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
              >
                <Check aria-hidden="true" className="h-4 w-4" />
                Save
              </button>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded border px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${laneClass}`}
                >
                  {player.lane}
                </span>
                <h3 className="truncate text-base font-bold text-slate-50">{player.ign}</h3>
                <span className="text-xs text-muted tabular-nums">
                  {pool.totalGames} {pool.totalGames === 1 ? 'game' : 'games'}
                  {pool.usedOverride ? ' (override)' : ''}
                </span>
              </div>
              {overrideTooLow ? (
                <p className="mt-1 text-[11px] text-pick tabular-nums">
                  Override ({player.totalGamesOverride}) is below recorded hero games (
                  {pool.summedHeroGames}); capped to {pool.summedHeroGames} so pick rate stays ≤100%.
                </p>
              ) : null}
              {player.notes ? <p className="mt-1 text-xs text-muted">{player.notes}</p> : null}
            </div>

            {!readOnly ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setAddingHero((prev) => !prev);
                    setError('');
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-accent/40 bg-accent/10 px-3 text-xs font-semibold text-accent transition-colors hover:bg-accent/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
                >
                  <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                  Add Hero
                </button>
                <button
                  type="button"
                  onClick={openPlayerEdit}
                  aria-label={`Edit ${player.ign}`}
                  className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-border-subtle bg-surface-raised text-muted hover:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                >
                  <Edit3 aria-hidden="true" className="h-4 w-4" />
                </button>
                {confirmDeletePlayer ? (
                  <div className="flex items-center gap-1 rounded-lg border border-loss/40 bg-loss/10 px-1.5 py-0.5">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleDeletePlayer}
                      className="inline-flex min-h-[34px] items-center rounded px-2 text-xs font-semibold text-loss hover:bg-loss/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-loss/50"
                    >
                      Delete
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => setConfirmDeletePlayer(false)}
                      aria-label="Cancel delete player"
                      className="inline-flex h-[34px] w-[30px] items-center justify-center rounded text-muted hover:text-slate-100"
                    >
                      <X aria-hidden="true" className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeletePlayer(true)}
                    aria-label={`Delete ${player.ign}`}
                    className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-border-subtle bg-surface-raised text-muted hover:border-loss/50 hover:text-loss focus:outline-none focus-visible:ring-2 focus-visible:ring-loss/40"
                  >
                    <Trash2 aria-hidden="true" className="h-4 w-4" />
                  </button>
                )}
              </div>
            ) : null}
          </div>
        )}

        {addingHero && !readOnly ? (
          <form
            onSubmit={handleAddHero}
            className="space-y-3 rounded-lg border border-border-subtle bg-surface-raised p-3"
          >
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
              <div className="sm:col-span-5">
                <span className="mb-1 block text-[11px] font-medium text-muted">Hero</span>
                {selectedHero ? (
                  <div className="flex min-h-[42px] items-center gap-2 rounded-lg border border-accent/40 bg-surface px-2.5">
                    <HeroBadge heroId={selectedHero.id} size="sm" />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-100">
                      {selectedHero.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedHero(null)}
                      aria-label="Change selected hero"
                      className="inline-flex h-8 w-8 items-center justify-center rounded text-muted hover:text-slate-100"
                    >
                      <X aria-hidden="true" className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <HeroAutocomplete
                    autoFocus
                    excludedIds={excludedIds}
                    placeholder="Search hero (e.g. yz, haya)..."
                    onSelect={(hero) => setSelectedHero(hero)}
                  />
                )}
              </div>

              <label className="flex flex-col gap-1 sm:col-span-2">
                <span className="text-[11px] font-medium text-muted">Games</span>
                <input
                  type="number"
                  min="0"
                  inputMode="numeric"
                  value={manualGames}
                  onChange={(e) => setManualGames(e.target.value)}
                  placeholder="0"
                  className="min-h-[42px] rounded-lg border border-border-subtle bg-surface px-2.5 text-sm text-slate-100 tabular-nums focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                />
              </label>

              <label className="flex flex-col gap-1 sm:col-span-2">
                <span className="text-[11px] font-medium text-muted">Wins</span>
                <input
                  type="number"
                  min="0"
                  inputMode="numeric"
                  value={manualWins}
                  onChange={(e) => setManualWins(e.target.value)}
                  placeholder="0"
                  className="min-h-[42px] rounded-lg border border-border-subtle bg-surface px-2.5 text-sm text-slate-100 tabular-nums focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                />
              </label>

              <label className="flex flex-col gap-1 sm:col-span-3">
                <span className="text-[11px] font-medium text-muted">Comfort</span>
                <select
                  value={comfortTier}
                  onChange={(e) => setComfortTier(e.target.value)}
                  className="min-h-[42px] rounded-lg border border-border-subtle bg-surface px-2.5 text-sm text-slate-100 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                >
                  <option value="">None</option>
                  {COMFORT_TIERS.map((tier) => (
                    <option key={tier} value={tier}>
                      {COMFORT_META[tier].label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setAddingHero(false);
                  setSelectedHero(null);
                  setError('');
                }}
                className="inline-flex min-h-[40px] items-center rounded-lg border border-border-subtle bg-surface px-3 text-xs font-medium text-slate-200 hover:bg-white/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !selectedHero}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-accent px-3.5 text-xs font-semibold text-canvas hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
              >
                <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                Save Hero
              </button>
            </div>
          </form>
        ) : null}

        {error ? <p className="text-xs font-medium text-loss">{error}</p> : null}
      </div>

      {pool.heroes.length === 0 ? (
        <div className="border-t border-border-subtle px-4 py-4 text-xs text-muted">
          {readOnly ? (
            'No heroes tracked yet.'
          ) : (
            <>
              No heroes tracked yet. Tap <strong className="text-slate-200">+ Add Hero</strong> to
              enter baseline stats or log matches on the Matches tab.
            </>
          )}
        </div>
      ) : (
        <div>
          {pool.heroes.map((entry) => (
            <HeroRow
              key={entry.heroId}
              teamId={teamId}
              playerId={player.id}
              entry={entry}
              readOnly={readOnly}
            />
          ))}
        </div>
      )}
    </section>
  );
}

export function RosterTab({
  team,
  players,
  heroStats,
  matches,
  matchPicks,
  readOnly = false,
}) {
  const [showAddPlayer, setShowAddPlayer] = useState(false);

  const orderedPlayers = useMemo(() => {
    const laneRank = new Map(LANES.map((lane, index) => [lane, index]));
    return [...players].sort((a, b) => {
      const la = laneRank.get(a.lane) ?? 99;
      const lb = laneRank.get(b.lane) ?? 99;
      if (la !== lb) return la - lb;
      const so = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
      if (so !== 0) return so;
      return a.ign.localeCompare(b.ign);
    });
  }, [players]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-100">Enemy Roster & Hero Pools</h2>
          <p className="text-xs text-muted">
            {readOnly
              ? 'Read-only hero pools combining baseline counts with logged matches.'
              : 'Combine baseline manual counts with logged matches. Use +1W / +1L for quick updates.'}
          </p>
        </div>
        {!readOnly && !showAddPlayer ? (
          <button
            type="button"
            onClick={() => setShowAddPlayer(true)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-accent px-3.5 text-sm font-semibold text-canvas hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <UserPlus aria-hidden="true" className="h-4 w-4" />
            Add Player
          </button>
        ) : null}
      </div>

      {!readOnly && showAddPlayer ? (
        <AddPlayerForm teamId={team.id} onClose={() => setShowAddPlayer(false)} />
      ) : null}

      {orderedPlayers.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border-subtle bg-surface p-8 text-center">
          <UsersEmpty readOnly={readOnly} onAdd={() => setShowAddPlayer(true)} />
        </div>
      ) : (
        <div className="space-y-4">
          {orderedPlayers.map((player) => (
            <PlayerCard
              key={player.id}
              teamId={team.id}
              player={player}
              heroStats={heroStats}
              matches={matches}
              matchPicks={matchPicks}
              readOnly={readOnly}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function UsersEmpty({ onAdd, readOnly = false }) {
  return (
    <div className="mx-auto max-w-sm space-y-3">
      <p className="text-sm font-semibold text-slate-100">No players on this roster yet</p>
      <p className="text-xs text-muted">
        {readOnly
          ? 'No players have been added to this scouting board yet.'
          : 'Add the enemy EXP, Jungle, Mid, Gold, Roam, or Sub players to track their signature heroes and pick rates.'}
      </p>
      {!readOnly ? (
        <button
          type="button"
          onClick={onAdd}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-accent px-4 text-sm font-semibold text-canvas hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          <UserPlus aria-hidden="true" className="h-4 w-4" />
          Add first player
        </button>
      ) : null}
    </div>
  );
}

export default RosterTab;
