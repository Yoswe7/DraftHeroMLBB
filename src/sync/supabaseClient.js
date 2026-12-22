import { createClient } from '@supabase/supabase-js';

let cachedClient = null;

function getEnv() {
  return typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {};
}

function readTrimmed(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Reports which Supabase public key env var is configured.
 * @returns {'publishable' | 'legacy_anon' | 'none'}
 */
export function getSupabaseKeyType() {
  const env = getEnv();
  if (readTrimmed(env.VITE_SUPABASE_PUBLISHABLE_KEY)) return 'publishable';
  if (readTrimmed(env.VITE_SUPABASE_ANON_KEY)) return 'legacy_anon';
  return 'none';
}

function getConfig() {
  const env = getEnv();
  const url = readTrimmed(env.VITE_SUPABASE_URL);
  const key =
    readTrimmed(env.VITE_SUPABASE_PUBLISHABLE_KEY) || readTrimmed(env.VITE_SUPABASE_ANON_KEY);
  return { url, key };
}

/**
 * True when both Supabase URL and a public API key are configured.
 * @returns {boolean}
 */
export function isSupabaseConfigured() {
  const { url, key } = getConfig();
  return Boolean(url && key);
}

/**
 * Lazy singleton Supabase client. Returns null in unconfigured / offline-only mode.
 * @returns {import('@supabase/supabase-js').SupabaseClient | null}
 */
export function getSupabaseClient() {
  if (cachedClient) return cachedClient;
  const { url, key } = getConfig();
  if (!url || !key) return null;
  cachedClient = createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  return cachedClient;
}
