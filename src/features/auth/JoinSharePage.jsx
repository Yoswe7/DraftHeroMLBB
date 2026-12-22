import { useEffect, useId, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  CloudOff,
  Loader2,
  Lock,
  Mail,
} from 'lucide-react';
import { useAuth } from '../../sync/AuthContext.jsx';
import { syncEngine } from '../../sync/syncEngine.js';

const AUTH_MODES = [
  { id: 'signin', label: 'Sign in' },
  { id: 'signup', label: 'Create account' },
  { id: 'magic', label: 'Magic link' },
];

export function InlineSignInForm({
  heading,
  description,
  compact = false,
  onSignedIn,
}) {
  const { signInWithEmail, signUpWithEmail, signInWithMagicLink, signInWithGoogle } = useAuth();
  const idPrefix = useId();
  const emailId = `${idPrefix}-email`;
  const passwordId = `${idPrefix}-password`;
  const [mode, setMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError('Enter your email address.');
      return;
    }
    if (mode !== 'magic' && password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (mode === 'magic') {
        const result = await signInWithMagicLink(cleanEmail);
        if (result.error) {
          setError(result.error.message || 'Could not send magic link.');
          return;
        }
        setNotice(`Check ${cleanEmail} for your sign-in link.`);
        return;
      }

      const result =
        mode === 'signup'
          ? await signUpWithEmail(cleanEmail, password)
          : await signInWithEmail(cleanEmail, password);

      if (result.error) {
        setError(result.error.message || 'Could not complete authentication.');
        return;
      }

      if (mode === 'signup' && !result.data?.session) {
        setNotice(`Account created. Check ${cleanEmail} to confirm your email, then sign in.`);
        setMode('signin');
        setPassword('');
        return;
      }

      setPassword('');
      onSignedIn?.(result.data?.user ?? null);
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogle() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await signInWithGoogle();
      if (result.error) {
        setError(result.error.message || 'Google sign-in failed.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={compact ? 'space-y-3' : 'space-y-4'}>
      {heading || description ? (
        <div>
          {heading ? (
            <h3 className={compact ? 'text-sm font-semibold text-slate-100' : 'text-base font-bold text-slate-100'}>
              {heading}
            </h3>
          ) : null}
          {description ? (
            <p className="mt-1 text-xs leading-relaxed text-muted">{description}</p>
          ) : null}
        </div>
      ) : null}

      <div
        role="tablist"
        aria-label="Sign-in method"
        className="grid grid-cols-3 gap-1 rounded-lg border border-border-subtle bg-surface-raised p-1"
      >
        {AUTH_MODES.map((tab) => {
          const active = mode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setMode(tab.id);
                setError('');
                setNotice('');
              }}
              className={`min-h-[36px] rounded-md px-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                active
                  ? 'bg-surface text-slate-50 shadow-sm'
                  : 'text-muted hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <form onSubmit={handleSubmit} className="space-y-2.5" noValidate>
        <div>
          <label className="sr-only" htmlFor={emailId}>
            Email address
          </label>
          <div className="relative">
            <Mail
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
            />
            <input
              id={emailId}
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="coach@team.gg"
              disabled={busy}
              className="min-h-[42px] w-full rounded-lg border border-border-subtle bg-canvas pl-9 pr-3 text-sm text-slate-100 placeholder:text-muted/70 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:opacity-50"
            />
          </div>
        </div>

        {mode !== 'magic' ? (
          <div>
            <label className="sr-only" htmlFor={passwordId}>
              Password
            </label>
            <div className="relative">
              <Lock
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
              />
              <input
                id={passwordId}
                type="password"
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={mode === 'signup' ? 'Create password (6+ chars)' : 'Password'}
                disabled={busy}
                className="min-h-[42px] w-full rounded-lg border border-border-subtle bg-canvas pl-9 pr-3 text-sm text-slate-100 placeholder:text-muted/70 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:opacity-50"
              />
            </div>
          </div>
        ) : null}

        <button
          type="submit"
          disabled={busy}
          className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-canvas transition-colors hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
        >
          {busy ? <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" /> : null}
          {mode === 'magic'
            ? 'Send magic link'
            : mode === 'signup'
              ? 'Create account'
              : 'Sign in'}
        </button>
      </form>

      <div className="flex items-center gap-3 text-[11px] uppercase tracking-wider text-muted">
        <span className="h-px flex-1 bg-border-subtle" />
        <span>or</span>
        <span className="h-px flex-1 bg-border-subtle" />
      </div>

      <button
        type="button"
        onClick={handleGoogle}
        disabled={busy}
        className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-border-subtle bg-surface-raised px-4 text-sm font-medium text-slate-100 transition-colors hover:border-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
      >
        Continue with Google
      </button>

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-loss/50 bg-loss/10 px-3 py-2 text-xs text-rose-200"
        >
          <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-loss" />
          <span>{error}</span>
        </div>
      ) : null}

      {notice ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border border-win/40 bg-win/10 px-3 py-2 text-xs text-emerald-100"
        >
          <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-win" />
          <span>{notice}</span>
        </div>
      ) : null}
    </div>
  );
}

function classifyJoinError(error) {
  const message = String(error?.message ?? error ?? '');
  if (/SIGN_IN_REQUIRED/i.test(message)) return 'sign-in-required';
  if (/INVALID_SHARE_TOKEN/i.test(message)) {
    return 'This share link is invalid, revoked, or no longer active. Ask the team owner for a fresh link.';
  }
  if (/AUTH_REQUIRED/i.test(message)) {
    return 'A session could not be started to open this link. Sign in below or try again.';
  }
  return message || 'Could not open this share link. Check your connection and try again.';
}

export function JoinSharePage({ token, onJoined, onBack }) {
  const { configured, session, user, isAnonymous, loading, ensureAnonymousSession } = useAuth();
  const [status, setStatus] = useState('checking');
  const [errorMessage, setErrorMessage] = useState('');
  const [attempt, setAttempt] = useState(0);
  const onJoinedRef = useRef(onJoined);

  useEffect(() => {
    onJoinedRef.current = onJoined;
  }, [onJoined]);

  const cleanToken = String(token ?? '').trim();

  useEffect(() => {
    if (!configured || loading || !cleanToken) return undefined;

    let cancelled = false;

    async function runJoin() {
      if (!session) {
        const anonResult = await ensureAnonymousSession();
        if (cancelled) return;
        if (anonResult.error) {
          setStatus('error');
          setErrorMessage(
            anonResult.error.message ||
              'Could not start a viewer session. Sign in below or ask the owner to enable anonymous sign-ins.',
          );
          return;
        }
        // Auth listener will update session and trigger the next attempt automatically.
        return;
      }

      setErrorMessage('');
      setStatus('joining');

      try {
        const joined = await syncEngine.joinTeamByShareToken(cleanToken);
        if (cancelled) return;
        const teamId = joined?.team_id ?? joined?.teamId;
        if (!teamId) {
          setStatus('error');
          setErrorMessage('Share link succeeded but returned no team ID.');
          return;
        }
        try {
          await syncEngine.pullTeamDelta(teamId);
        } catch {
          // Proceed even if initial delta pull hits a transient hiccup; TeamPage retries on mount.
        }
        if (cancelled) return;
        setStatus('joined');
        onJoinedRef.current?.(teamId);
      } catch (err) {
        if (cancelled) return;
        const classified = classifyJoinError(err);
        if (classified === 'sign-in-required') {
          setStatus('needs-sign-in');
          setErrorMessage('');
          return;
        }
        setStatus('error');
        setErrorMessage(classified);
      }
    }

    runJoin();
    return () => {
      cancelled = true;
    };
  }, [attempt, cleanToken, configured, ensureAnonymousSession, isAnonymous, loading, session, user?.id]);

  const effectiveStatus = !cleanToken ? 'error' : status;
  const effectiveError = !cleanToken ? 'This share link is missing a token.' : errorMessage;

  return (
    <div className="min-h-screen bg-canvas px-4 pt-safe pb-12 pb-safe">
      <div className="mx-auto max-w-md pt-6 sm:pt-12">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-3 text-sm font-medium text-slate-200 transition-colors hover:border-accent/60 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Back to Teams
        </button>

        <section className="mt-4 rounded-xl border border-border-subtle bg-surface p-5 sm:p-6">
          {!configured ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-surface-raised text-muted">
                  <CloudOff aria-hidden="true" className="h-5 w-5" />
                </span>
                <h1 className="text-lg font-bold tracking-tight text-slate-50">
                  Cloud sharing is not configured
                </h1>
              </div>
              <p className="text-sm leading-relaxed text-muted">
                This app is running in pure local-only mode. Add your Supabase URL and publishable
                key to <code className="rounded bg-surface-raised px-1.5 py-0.5 text-xs text-slate-200">.env.local</code>{' '}
                (see <code className="rounded bg-surface-raised px-1.5 py-0.5 text-xs text-slate-200">supabase/README.md</code>)
                to open shared scouting links.
              </p>
              <button
                type="button"
                onClick={onBack}
                className="inline-flex min-h-[42px] w-full items-center justify-center rounded-lg bg-accent px-4 text-sm font-semibold text-canvas hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                Return to local teams
              </button>
            </div>
          ) : loading || effectiveStatus === 'checking' || effectiveStatus === 'joining' || effectiveStatus === 'joined' ? (
            <div className="flex flex-col items-center py-6 text-center">
              <Loader2 aria-hidden="true" className="h-7 w-7 animate-spin text-accent" />
              <h1 className="mt-3 text-lg font-bold tracking-tight text-slate-50">
                {effectiveStatus === 'joined' ? 'Opening team…' : 'Opening shared scouting report…'}
              </h1>
              <p className="mt-1 text-xs text-muted">
                {effectiveStatus === 'joined'
                  ? 'Caching roster and draft notes for offline use.'
                  : 'Verifying share link access with the team.'}
              </p>
            </div>
          ) : effectiveStatus === 'needs-sign-in' ? (
            <div className="space-y-4">
              <div>
                <h1 className="text-lg font-bold tracking-tight text-slate-50">
                  Sign in to edit this team
                </h1>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  This is an <strong className="text-slate-200">Editor</strong> share link. Sign in
                  so your scouting edits are attributed to your account and can be revoked anytime.
                </p>
              </div>
              <InlineSignInForm />
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-start gap-2.5 rounded-lg border border-loss/50 bg-loss/10 p-3 text-sm text-rose-200">
                <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-loss" />
                <div>
                  <h1 className="font-semibold text-rose-100">Could not open share link</h1>
                  <p className="mt-1 text-xs leading-relaxed text-rose-200/90">{effectiveError}</p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setAttempt((prev) => prev + 1)}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center rounded-lg bg-accent px-4 text-sm font-semibold text-canvas hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  Try again
                </button>
                <button
                  type="button"
                  onClick={onBack}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center rounded-lg border border-border-subtle bg-surface-raised px-4 text-sm font-medium text-slate-100 hover:border-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  Go back
                </button>
              </div>

              {!session || isAnonymous ? (
                <div className="border-t border-border-subtle pt-4">
                  <InlineSignInForm
                    compact
                    heading="Or sign in with an account"
                    description="If you already have an invite or editor access, sign in to open this team."
                  />
                </div>
              ) : null}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default JoinSharePage;
