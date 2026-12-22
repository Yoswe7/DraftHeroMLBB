import { useMemo, useState } from 'react';
import { Check, Save } from 'lucide-react';
import { repo } from '../../db/repository.js';
import { computePlayerHeroPool } from '../../domain/stats.js';
import { getHeroDisplay } from '../../data/heroes.js';
import { HeroBadge } from '../../components/HeroBadge.jsx';

function formatPct(value) {
  if (value == null || !Number.isFinite(value)) return '—';
  return `${Math.round(value * 100)}%`;
}

function NotesEditor({ team, readOnly = false }) {
  const [notes, setNotes] = useState(team.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState(false);
  const [error, setError] = useState('');

  const isDirty = notes !== (team.notes ?? '');

  async function handleSave() {
    setSaving(true);
    setError('');
    setSavedAt(false);
    try {
      await repo.updateTeam(team.id, { notes });
      setSavedAt(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save notes.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-3 rounded-xl border border-border-subtle bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-100">Team Scouting Notes</h2>
          <p className="text-xs text-muted">
            Game plan, early rotation habits, objective priorities, and draft tendencies.
          </p>
        </div>
        {!readOnly ? (
          <div className="flex items-center gap-2">
            {savedAt && !isDirty ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-win">
                <Check aria-hidden="true" className="h-3.5 w-3.5" />
                Saved
              </span>
            ) : null}
            <button
              type="button"
              disabled={saving || !isDirty}
              onClick={handleSave}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-accent px-3.5 text-sm font-semibold text-canvas hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-45"
            >
              <Save aria-hidden="true" className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save Notes'}
            </button>
          </div>
        ) : null}
      </div>

      {readOnly ? (
        <div className="rounded-lg border border-border-subtle bg-surface-raised/60 px-3.5 py-2.5 text-sm leading-relaxed text-slate-200">
          {team.notes?.trim() ? (
            <p className="whitespace-pre-wrap">{team.notes}</p>
          ) : (
            <p className="text-xs text-muted">No scouting notes added yet.</p>
          )}
        </div>
      ) : (
        <textarea
          rows={6}
          value={notes}
          onChange={(e) => {
            setNotes(e.target.value);
            setSavedAt(false);
          }}
          placeholder={`Example: ${team.name} loves early turtle trades around their Jungler spike. Avoid leaving flex EXP/Roam open on R1/R2...`}
          className="w-full rounded-lg border border-border-subtle bg-surface-raised px-3.5 py-2.5 text-sm leading-relaxed text-slate-100 placeholder:text-muted/70 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        />
      )}
      {error ? <p className="text-xs font-medium text-loss">{error}</p> : null}
    </section>
  );
}

function BanFrequencyCard({ title, subtitle, items, emptyText }) {
  return (
    <section className="rounded-xl border border-border-subtle bg-surface p-4">
      <h3 className="text-sm font-bold text-slate-100">{title}</h3>
      <p className="text-xs text-muted">{subtitle}</p>
      {items.length === 0 ? (
        <p className="mt-3 text-xs text-muted">{emptyText}</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {items.slice(0, 8).map((item) => {
            const hero = getHeroDisplay(item.heroId);
            return (
              <li
                key={item.heroId}
                className="flex items-center justify-between gap-2 rounded-lg border border-border-subtle bg-surface-raised/60 px-2.5 py-2"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <HeroBadge heroId={item.heroId} size="sm" />
                  <span className="truncate text-sm font-medium text-slate-100">{hero.name}</span>
                </div>
                <span className="shrink-0 text-xs font-semibold text-slate-200 tabular-nums">
                  {item.count} {item.count === 1 ? 'ban' : 'bans'}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function NotesBansTab({
  team,
  players,
  heroStats,
  matches,
  matchPicks,
  summary,
  readOnly = false,
}) {
  const mustRespect = useMemo(() => {
    const flagged = [];
    for (const player of players) {
      const pool = computePlayerHeroPool(player, heroStats, matches, matchPicks);
      for (const entry of pool.heroes) {
        const isSignature = entry.comfortTier === 'signature';
        const isHighPick = entry.totalGames >= 2 && entry.pickRate != null && entry.pickRate >= 0.4;
        const isHighWr = entry.totalGames >= 2 && entry.winRate != null && entry.winRate >= 0.65;
        if (!isSignature && !isHighPick && !isHighWr) continue;

        const reasons = [];
        if (isSignature) reasons.push('Signature');
        if (isHighPick) reasons.push('High Pick');
        if (isHighWr) reasons.push('High WR');

        const score =
          (isSignature ? 3 : 0) +
          (isHighPick ? 2 : 0) +
          (isHighWr ? 2 : 0) +
          (entry.winRate ?? 0) +
          (entry.pickRate ?? 0);

        flagged.push({
          key: `${player.id}-${entry.heroId}`,
          playerIgn: player.ign,
          lane: player.lane,
          entry,
          reasons,
          score,
        });
      }
    }
    return flagged.sort((a, b) => b.score - a.score || b.entry.totalGames - a.entry.totalGames);
  }, [players, heroStats, matches, matchPicks]);

  return (
    <div className="space-y-4">
      <NotesEditor key={team.id} team={team} readOnly={readOnly} />

      <section className="rounded-xl border border-border-subtle bg-surface p-4">
        <h3 className="text-sm font-bold text-slate-100">Must-Respect Heroes</h3>
        <p className="text-xs text-muted">
          Auto-derived from Signature comfort picks, ≥40% pick rate (2+ games), or ≥65% win rate
          (2+ games).
        </p>

        {mustRespect.length === 0 ? (
          <p className="mt-3 text-xs text-muted">
            Tag a player&apos;s hero as <strong className="text-slate-200">Signature</strong> or
            record 2+ games on the Roster tab to surface priority bans here.
          </p>
        ) : (
          <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {mustRespect.map((item) => {
              const hero = getHeroDisplay(item.entry.heroId);
              return (
                <li
                  key={item.key}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border-subtle bg-surface-raised/60 px-3 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <HeroBadge heroId={item.entry.heroId} size="md" />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-slate-100">
                        {hero.name}
                      </div>
                      <div className="truncate text-xs text-muted">
                        {item.playerIgn} · {item.lane}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {item.reasons.map((reason) => (
                          <span
                            key={reason}
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                              reason === 'Signature'
                                ? 'border-pick/40 bg-pick/15 text-pick'
                                : reason === 'High WR'
                                  ? 'border-win/40 bg-win/15 text-win'
                                  : 'border-accent/40 bg-accent/15 text-accent'
                            }`}
                          >
                            {reason}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <div className="text-xs font-semibold text-slate-100">
                      {formatPct(item.entry.pickRate)} pick
                    </div>
                    <div className="text-xs font-semibold text-win">
                      {formatPct(item.entry.winRate)} WR
                    </div>
                    <div className="text-[11px] text-muted">
                      ({item.entry.totalWins}/{item.entry.totalGames})
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <BanFrequencyCard
          title={`Most Banned Against ${team.name}`}
          subtitle="Heroes opponents target-ban when playing them"
          items={summary.topOpponentBans}
          emptyText="No opponent bans logged yet."
        />
        <BanFrequencyCard
          title={`Most Banned By ${team.name}`}
          subtitle="Heroes this team removes first in draft"
          items={summary.topScoutedBans}
          emptyText="No bans by this team logged yet."
        />
      </div>
    </div>
  );
}

export default NotesBansTab;
