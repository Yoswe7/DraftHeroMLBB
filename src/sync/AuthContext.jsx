import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient.js';
import { syncEngine } from './syncEngine.js';

const AuthContext = createContext(null);

const UNCONFIGURED_ERROR = new Error(
  'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local to enable cloud accounts.',
);

function getDefaultRedirectUrl() {
  if (typeof window === 'undefined') return undefined;
  const hash = window.location.hash.startsWith('#/') ? window.location.hash : '';
  return `${window.location.origin}${window.location.pathname}${hash}`;
}

function getErrorMessage(error) {
  if (!error) return '';
  if (typeof error === 'string') return error;
  return error.message || 'Authentication failed. Please try again.';
}

export function AuthProvider({ children }) {
  const configured = isSupabaseConfigured();
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(configured);
  const [authError, setAuthError] = useState('');
  const claimedUserIdRef = useRef(null);
  const anonInFlightRef = useRef(null);

  const maybeClaimInvites = useCallback((nextSession) => {
    const nextUser = nextSession?.user ?? null;
    if (!nextUser || nextUser.is_anonymous) return;
    if (claimedUserIdRef.current === nextUser.id) return;
    claimedUserIdRef.current = nextUser.id;
    syncEngine.claimPendingInvites().catch(() => {});
  }, []);

  useEffect(() => {
    if (!configured) return undefined;

    const supabase = getSupabaseClient();
    if (!supabase) return undefined;

    let active = true;

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setAuthError(getErrorMessage(error));
        }
        const initialSession = data?.session ?? null;
        setSession(initialSession);
        setLoading(false);
        maybeClaimInvites(initialSession);
      })
      .catch((error) => {
        if (!active) return;
        setAuthError(getErrorMessage(error));
        setLoading(false);
      });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession ?? null);
      setLoading(false);
      if (!nextSession?.user) {
        claimedUserIdRef.current = null;
      } else {
        setAuthError('');
        maybeClaimInvites(nextSession);
      }
    });

    return () => {
      active = false;
      listener?.subscription?.unsubscribe();
    };
  }, [configured, maybeClaimInvites]);

  const signInWithEmail = useCallback(
    async (email, password) => {
      if (!configured) return { data: null, error: UNCONFIGURED_ERROR };
      const supabase = getSupabaseClient();
      if (!supabase) return { data: null, error: UNCONFIGURED_ERROR };
      setAuthError('');
      try {
        const result = await supabase.auth.signInWithPassword({
          email: String(email ?? '').trim(),
          password: String(password ?? ''),
        });
        if (result.error) setAuthError(getErrorMessage(result.error));
        return result;
      } catch (error) {
        setAuthError(getErrorMessage(error));
        return { data: null, error };
      }
    },
    [configured],
  );

  const signUpWithEmail = useCallback(
    async (email, password) => {
      if (!configured) return { data: null, error: UNCONFIGURED_ERROR };
      const supabase = getSupabaseClient();
      if (!supabase) return { data: null, error: UNCONFIGURED_ERROR };
      setAuthError('');
      try {
        const result = await supabase.auth.signUp({
          email: String(email ?? '').trim(),
          password: String(password ?? ''),
          options: { emailRedirectTo: getDefaultRedirectUrl() },
        });
        if (result.error) setAuthError(getErrorMessage(result.error));
        return result;
      } catch (error) {
        setAuthError(getErrorMessage(error));
        return { data: null, error };
      }
    },
    [configured],
  );

  const signInWithMagicLink = useCallback(
    async (email, redirectTo) => {
      if (!configured) return { data: null, error: UNCONFIGURED_ERROR };
      const supabase = getSupabaseClient();
      if (!supabase) return { data: null, error: UNCONFIGURED_ERROR };
      setAuthError('');
      try {
        const result = await supabase.auth.signInWithOtp({
          email: String(email ?? '').trim(),
          options: { emailRedirectTo: redirectTo || getDefaultRedirectUrl() },
        });
        if (result.error) setAuthError(getErrorMessage(result.error));
        return result;
      } catch (error) {
        setAuthError(getErrorMessage(error));
        return { data: null, error };
      }
    },
    [configured],
  );

  const signInWithGoogle = useCallback(
    async (redirectTo) => {
      if (!configured) return { data: null, error: UNCONFIGURED_ERROR };
      const supabase = getSupabaseClient();
      if (!supabase) return { data: null, error: UNCONFIGURED_ERROR };
      setAuthError('');
      try {
        const result = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: { redirectTo: redirectTo || getDefaultRedirectUrl() },
        });
        if (result.error) setAuthError(getErrorMessage(result.error));
        return result;
      } catch (error) {
        setAuthError(getErrorMessage(error));
        return { data: null, error };
      }
    },
    [configured],
  );

  const ensureAnonymousSession = useCallback(async () => {
    if (!configured) return { data: null, error: UNCONFIGURED_ERROR };
    const supabase = getSupabaseClient();
    if (!supabase) return { data: null, error: UNCONFIGURED_ERROR };
    if (anonInFlightRef.current) return anonInFlightRef.current;
    setAuthError('');
    const task = (async () => {
      try {
        const { data: existingData } = await supabase.auth.getSession();
        if (existingData?.session) {
          return {
            data: { session: existingData.session, user: existingData.session.user },
            error: null,
          };
        }
        const result = await supabase.auth.signInAnonymously();
        if (result.error) setAuthError(getErrorMessage(result.error));
        return result;
      } catch (error) {
        setAuthError(getErrorMessage(error));
        return { data: null, error };
      } finally {
        anonInFlightRef.current = null;
      }
    })();
    anonInFlightRef.current = task;
    return task;
  }, [configured]);

  const signOut = useCallback(async () => {
    if (!configured) {
      setSession(null);
      setAuthError('');
      return { error: null };
    }
    const supabase = getSupabaseClient();
    if (!supabase) {
      setSession(null);
      return { error: null };
    }
    setAuthError('');
    try {
      // Only clear Supabase auth session; local IndexedDB teams stay untouched on this device.
      const result = await supabase.auth.signOut();
      if (result.error) {
        setAuthError(getErrorMessage(result.error));
      } else {
        claimedUserIdRef.current = null;
        setSession(null);
      }
      return result;
    } catch (error) {
      setAuthError(getErrorMessage(error));
      return { error };
    }
  }, [configured]);

  const user = session?.user ?? null;
  const isAnonymous = Boolean(user?.is_anonymous);

  const value = useMemo(
    () => ({
      configured,
      session,
      user,
      isAnonymous,
      loading,
      authError,
      signInWithEmail,
      signUpWithEmail,
      signInWithMagicLink,
      signInWithGoogle,
      ensureAnonymousSession,
      signOut,
    }),
    [
      configured,
      session,
      user,
      isAnonymous,
      loading,
      authError,
      signInWithEmail,
      signUpWithEmail,
      signInWithMagicLink,
      signInWithGoogle,
      ensureAnonymousSession,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider.');
  }
  return ctx;
}
