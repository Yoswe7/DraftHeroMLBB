import { useState } from 'react';
import { Check, Download, Link2, Lock, Mail } from 'lucide-react';
import { repo } from '../../db/repository.js';

function slugify(name) {
  return (
    String(name ?? 'team')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'team'
  );
}

export function ShareTab({ team }) {
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState(false);
  const [error, setError] = useState('');

  async function handleExportJson() {
    setExporting(true);
    setError('');
    setExported(false);
    try {
      const payload = await repo.exportBackupData(team.id);
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const dateStamp = new Date().toISOString().slice(0, 10);
      link.href = url;
      link.download = `mlbb-scout-${slugify(team.name)}-${dateStamp}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setExported(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export team JSON.');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-border-subtle bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-accent/35 bg-accent/10 text-accent">
              <Lock aria-hidden="true" className="h-5 w-5" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-slate-100">
                  Private (Local on this device)
                </h2>
                <span className="rounded-md border border-win/40 bg-win/15 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-win">
                  Active
                </span>
              </div>
              <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted">
                All scouting notes, rosters, hero pools, and match logs for{' '}
                <strong className="text-slate-200">{team.name}</strong> live strictly in your
                browser&apos;s IndexedDB. Nothing is uploaded to any server in Phase 1.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border-subtle pt-4">
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportJson}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-canvas hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
          >
            <Download aria-hidden="true" className="h-4 w-4" />
            {exporting ? 'Exporting...' : 'Export Team JSON'}
          </button>
          {exported ? (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-win">
              <Check aria-hidden="true" className="h-4 w-4" />
              Downloaded JSON file
            </span>
          ) : null}
          <span className="text-xs text-muted">
            Share manually via Discord or drive — teammates can import it from the Teams page.
          </span>
        </div>
        {error ? <p className="mt-2 text-xs font-medium text-loss">{error}</p> : null}
      </section>

      <section
        aria-disabled="true"
        className="space-y-4 rounded-xl border border-dashed border-border-subtle bg-surface/60 p-4 opacity-70 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-200">Cloud Sharing Preview</h3>
            <p className="text-xs text-muted">
              Unlocked when Supabase sync is configured in Phase 2.
            </p>
          </div>
          <span className="rounded-md border border-border-subtle bg-surface-raised px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
            Phase 2
          </span>
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-subtle bg-surface p-3">
            <div className="flex items-center gap-2.5">
              <Link2 aria-hidden="true" className="h-4 w-4 text-muted" />
              <div>
                <div className="text-sm font-medium text-slate-200">Anyone with link</div>
                <div className="text-xs text-muted">Share a read-only or collaborative link</div>
              </div>
            </div>
            <select
              disabled
              defaultValue="viewer"
              aria-label="Link access mode (Phase 2)"
              className="min-h-[40px] cursor-not-allowed rounded-lg border border-border-subtle bg-surface-raised px-3 text-sm text-muted"
            >
              <option value="viewer">Viewer</option>
              <option value="editor">Editor</option>
            </select>
          </div>

          <div className="flex flex-col gap-2 rounded-lg border border-border-subtle bg-surface p-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Mail
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
              />
              <input
                type="email"
                disabled
                placeholder="Invite coach or analyst by email..."
                aria-label="Invite by email (Phase 2)"
                className="min-h-[40px] w-full cursor-not-allowed rounded-lg border border-border-subtle bg-surface-raised pl-9 pr-3 text-sm text-muted placeholder:text-muted/60"
              />
            </div>
            <button
              type="button"
              disabled
              className="inline-flex min-h-[40px] cursor-not-allowed items-center justify-center rounded-lg border border-border-subtle bg-surface-raised px-4 text-sm font-medium text-muted"
            >
              Invite
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

export default ShareTab;
