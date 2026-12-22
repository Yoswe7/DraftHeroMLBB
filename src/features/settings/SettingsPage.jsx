import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Cloud,
  Database,
  Download,
  ImageOff,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Upload,
  UserCheck,
} from 'lucide-react';
import { isScreenshotImportConfigured } from '../../adapters/screenshotImport.js';
import { HEROES, HERO_ROSTER_META } from '../../data/heroes.js';
import { repo } from '../../db/repository.js';
import { useAuth } from '../../sync/AuthContext.jsx';
import { InlineSignInForm } from '../auth/JoinSharePage.jsx';

function formatBackupFilename() {
  const date = new Date().toISOString().slice(0, 10);
  return `mlbb-scout-backup-${date}.json`;
}

export function SettingsPage({ onBack, updateAvailable = false, onApplyUpdate }) {
  const fileInputRef = useRef(null);
  const [statusMessage, setStatusMessage] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [pendingRaw, setPendingRaw] = useState(null);
  const [skippedCount, setSkippedCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const stats = useLiveQuery(() => repo.getStorageStats(), []);
  const screenshotReady = isScreenshotImportConfigured();
  const { configured: supabaseReady, user, isAnonymous, loading: authLoading, authError, signOut } =
    useAuth();

  const applyImportResult = (result, rawJson) => {
    if (!result.ok) {
      setStatusMessage(null);
      setPendingRaw(null);
      setSkippedCount(0);
      setErrorMessage(result.error || 'Backup file could not be imported.');
      return;
    }

    const { inserted, updated, skippedOlder } = result.counts;
    setErrorMessage('');
    setStatusMessage({ inserted, updated, skippedOlder });
    if (skippedOlder > 0) {
      setPendingRaw(rawJson);
      setSkippedCount(skippedOlder);
    } else {
      setPendingRaw(null);
      setSkippedCount(0);
    }
  };

  const handleExport = async () => {
    setBusy(true);
    setErrorMessage('');
    try {
      const payload = await repo.exportBackupData();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = formatBackupFilename();
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setErrorMessage(err?.message || 'Failed to export backup file.');
    } finally {
      setBusy(false);
    }
  };

  const handleImportFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setBusy(true);
    setErrorMessage('');
    setStatusMessage(null);
    try {
      const raw = await file.text();
      const result = await repo.importBackupData(raw, { force: false });
      applyImportResult(result, raw);
    } catch (err) {
      setPendingRaw(null);
      setSkippedCount(0);
      setErrorMessage(err?.message || 'Failed to read selected JSON file.');
    } finally {
      setBusy(false);
    }
  };

  const handleForceOverwrite = async () => {
    if (!pendingRaw) return;
    setBusy(true);
    setErrorMessage('');
    try {
      const result = await repo.importBackupData(pendingRaw, { force: true });
      applyImportResult(result, null);
    } catch (err) {
      setErrorMessage(err?.message || 'Failed to overwrite older local records.');
    } finally {
      setBusy(false);
    }
  };

  const handleDismissOverwrite = () => {
    setPendingRaw(null);
    setSkippedCount(0);
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
    }
  };

  const storageRows = [
    { label: 'Teams', value: stats?.teamCount },
    { label: 'Players', value: stats?.playerCount },
    { label: 'Hero entries', value: stats?.heroStatCount },
    { label: 'Matches', value: stats?.matchCount },
    { label: 'Queued sync', value: stats?.outboxCount },
  ];

  return (
    <div className="min-h-screen bg-canvas px-4 pt-safe pb-12 pb-safe">
      <div className="mx-auto max-w-3xl">
        <header className="flex items-center gap-3 border-b border-border-subtle py-4">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-3 text-sm font-medium text-slate-200 transition-colors hover:border-accent/60 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back
          </button>
          <h1 className="text-xl font-bold tracking-tight text-slate-50">Settings</h1>
        </header>

        <div className="mt-5 flex flex-col gap-4">
          {updateAvailable ? (
            <section
              aria-label="App update"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/50 bg-accent/10 p-4"
            >
              <div className="flex items-center gap-2.5 text-sm font-medium text-cyan-100">
                <RefreshCw className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                <span>A new offline version is ready.</span>
              </div>
              <button
                type="button"
                onClick={() => onApplyUpdate?.()}
                className="min-h-[40px] rounded-lg bg-accent px-4 text-sm font-semibold text-canvas transition-colors hover:bg-cyan-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
              >
                Update available · Reload
              </button>
            </section>
          ) : null}

          <section className="rounded-xl border border-border-subtle bg-surface p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-accent" aria-hidden="true" />
              <h2 className="text-base font-semibold text-slate-100">Local data</h2>
            </div>
            <p className="mt-1 text-xs text-muted">
              Stored privately in IndexedDB on this device for instant offline access.
            </p>
            <dl className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              {storageRows.map((item) => (
                <div
                  key={item.label}
                  className="rounded-lg border border-border-subtle bg-surface-raised/70 px-3 py-2.5"
                >
                  <dt className="text-xs text-muted">{item.label}</dt>
                  <dd className="mt-1 text-xl font-bold text-slate-50 tabular-nums">
                    {item.value == null ? '—' : item.value}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="rounded-xl border border-border-subtle bg-surface p-4 sm:p-5">
            <h2 className="text-base font-semibold text-slate-100">JSON backup &amp; restore</h2>
            <p className="mt-1 text-xs text-muted">
              Export all teams, rosters, hero stats, and matches to a single file, or merge a backup back in.
            </p>

            <div className="mt-4 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={handleExport}
                disabled={busy}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-canvas transition-colors hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Export JSON backup
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={busy}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-border-subtle bg-surface-raised px-4 text-sm font-medium text-slate-100 transition-colors hover:border-accent/60 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                Import JSON backup
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleImportFile}
                className="sr-only"
                aria-label="Import JSON backup file"
              />
            </div>

            {errorMessage ? (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-lg border border-loss/50 bg-loss/10 px-3 py-2.5 text-sm text-rose-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-loss" aria-hidden="true" />
                <span>{errorMessage}</span>
              </div>
            ) : null}

            {statusMessage ? (
              <div
                role="status"
                className="mt-4 rounded-lg border border-win/40 bg-win/10 px-3 py-2.5 text-sm text-emerald-100"
              >
                <div className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-win" aria-hidden="true" />
                  <p className="tabular-nums">
                    Import complete: <strong>{statusMessage.inserted}</strong> inserted,{' '}
                    <strong>{statusMessage.updated}</strong> updated,{' '}
                    <strong>{statusMessage.skippedOlder}</strong> skipped (older than local).
                  </p>
                </div>
              </div>
            ) : null}

            {pendingRaw && skippedCount > 0 ? (
              <div className="mt-3 rounded-lg border border-pick/50 bg-pick/10 p-3 text-sm text-amber-100">
                <p>
                  {skippedCount} older record{skippedCount === 1 ? '' : 's'} were preserved because local data has a newer timestamp.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleForceOverwrite}
                    disabled={busy}
                    className="min-h-[40px] rounded-lg border border-amber-400/80 bg-amber-500/20 px-3.5 text-xs font-semibold text-amber-100 transition-colors hover:bg-amber-500/30 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    Force overwrite older local records
                  </button>
                  <button
                    type="button"
                    onClick={handleDismissOverwrite}
                    disabled={busy}
                    className="min-h-[40px] rounded-lg border border-border-subtle bg-surface px-3.5 text-xs font-medium text-muted transition-colors hover:text-slate-100 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ) : null}
          </section>

          <section className="rounded-xl border border-border-subtle bg-surface p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-win" aria-hidden="true" />
                <h2 className="text-base font-semibold text-slate-100">Bundled hero roster</h2>
              </div>
              <span className="inline-flex items-center rounded-full border border-win/40 bg-win/15 px-2.5 py-0.5 text-xs font-semibold text-win">
                Offline ready
              </span>
            </div>
            <dl className="mt-3 grid grid-cols-1 gap-2 text-sm sm:grid-cols-3">
              <div className="rounded-lg border border-border-subtle bg-surface-raised/60 px-3 py-2">
                <dt className="text-xs text-muted">Heroes</dt>
                <dd className="font-semibold text-slate-100 tabular-nums">{HEROES.length}</dd>
              </div>
              <div className="rounded-lg border border-border-subtle bg-surface-raised/60 px-3 py-2">
                <dt className="text-xs text-muted">Patch</dt>
                <dd className="font-semibold text-slate-100 tabular-nums">{HERO_ROSTER_META.patch}</dd>
              </div>
              <div className="rounded-lg border border-border-subtle bg-surface-raised/60 px-3 py-2">
                <dt className="text-xs text-muted">Updated</dt>
                <dd className="font-semibold text-slate-100 tabular-nums">{HERO_ROSTER_META.updatedAt}</dd>
              </div>
            </dl>
          </section>

          <section className="rounded-xl border border-border-subtle bg-surface p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ImageOff className="h-4 w-4 text-muted" aria-hidden="true" />
                <h2 className="text-base font-semibold text-slate-100">AI screenshot import</h2>
              </div>
              <span className="inline-flex items-center rounded-full border border-border-subtle bg-surface-raised px-2.5 py-0.5 text-xs font-medium text-muted">
                {screenshotReady ? 'Configured' : 'Disabled (Phase 4 optional add-on)'}
              </span>
            </div>
            <p className="mt-2 text-xs text-muted">
              {screenshotReady
                ? 'An optional AI screenshot provider is configured on this device.'
                : 'No API key is required for core offline scouting. Manual entry, quick +1W/+1L taps, and match logs work completely offline.'}
            </p>
          </section>

          <section className="rounded-xl border border-border-subtle bg-surface p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UserCheck
                  className={`h-4 w-4 ${supabaseReady && user && !isAnonymous ? 'text-win' : 'text-muted'}`}
                  aria-hidden="true"
                />
                <h2 className="text-base font-semibold text-slate-100">Cloud account</h2>
              </div>
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                  !supabaseReady
                    ? 'border-border-subtle bg-surface-raised text-muted'
                    : user && !isAnonymous
                      ? 'border-win/40 bg-win/15 text-win'
                      : isAnonymous
                        ? 'border-pick/40 bg-pick/15 text-pick'
                        : 'border-border-subtle bg-surface-raised text-muted'
                }`}
              >
                {!supabaseReady
                  ? 'Not configured'
                  : authLoading
                    ? 'Checking…'
                    : user && !isAnonymous
                      ? 'Signed in'
                      : isAnonymous
                        ? 'Anonymous viewer'
                        : 'Signed out'}
              </span>
            </div>

            {!supabaseReady ? (
              <p className="mt-2 text-xs leading-relaxed text-muted">
                Supabase is not configured on this build. Copy{' '}
                <code className="rounded bg-surface-raised px-1.5 py-0.5 text-slate-200">.env.example</code>{' '}
                to <code className="rounded bg-surface-raised px-1.5 py-0.5 text-slate-200">.env.local</code>{' '}
                (see <code className="rounded bg-surface-raised px-1.5 py-0.5 text-slate-200">supabase/README.md</code>)
                to sign in and sync teams across devices.
              </p>
            ) : user && !isAnonymous ? (
              <div className="mt-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-subtle bg-surface-raised/60 px-3 py-2.5">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-slate-100">
                      {user.email || 'Signed-in account'}
                    </div>
                    <div className="text-xs text-muted">
                      Private local teams stay on this device even if you sign out.
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={signingOut}
                    onClick={handleSignOut}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-3 text-xs font-semibold text-slate-100 hover:border-loss/60 hover:text-loss focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    {signingOut ? 'Signing out…' : 'Sign out'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-3 space-y-4">
                {isAnonymous ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-surface-raised/60 px-3 py-2.5 text-xs">
                    <span className="text-slate-200">
                      Anonymous viewer session — sign in below to create cloud teams or join editor links.
                    </span>
                    <button
                      type="button"
                      disabled={signingOut}
                      onClick={handleSignOut}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-border-subtle bg-surface px-2.5 font-medium text-muted hover:text-slate-100 disabled:opacity-50"
                    >
                      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                      Sign out
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-muted">
                    Sign in to enable cloud sync, invite teammates, or accept editor share links.
                    Private local teams stay on this device either way.
                  </p>
                )}
                <InlineSignInForm compact />
              </div>
            )}

            {authError ? (
              <p className="mt-2 text-xs font-medium text-loss" role="alert">
                {authError}
              </p>
            ) : null}
          </section>

          <section className="rounded-xl border border-border-subtle bg-surface p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cloud
                  className={`h-4 w-4 ${supabaseReady ? 'text-accent' : 'text-muted'}`}
                  aria-hidden="true"
                />
                <h2 className="text-base font-semibold text-slate-100">Cloud sharing</h2>
              </div>
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                  supabaseReady
                    ? 'border-win/40 bg-win/15 text-win'
                    : 'border-border-subtle bg-surface-raised text-muted'
                }`}
              >
                {supabaseReady ? 'Configured' : 'Local only'}
              </span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-muted">
              {supabaseReady
                ? 'Supabase is configured. Open any team’s Share tab to enable cloud sync, create Viewer or Editor links, or invite coaches by email. Private local teams remain strictly on this device until promoted.'
                : 'Private local-first mode is active on this device. Team sync and share links unlock once Supabase credentials are added to .env.local (see supabase/README.md).'}
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}

export default SettingsPage;
