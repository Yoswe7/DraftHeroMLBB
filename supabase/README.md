# Supabase Setup (Phase 2 Sharing & Sync)

`mlbb-scout` works completely offline and locally without Supabase. Set up a Supabase project only when you want cloud sync and Google Docs-style team sharing (`Viewer` / `Editor` links or email invites).

## 1. Create a Supabase Project

1. Create a project in the [Supabase Dashboard](https://supabase.com/dashboard).
2. Copy your **Project URL** and **Publishable key** (`Settings` -> `API Keys`). (Legacy `anon` keys also work.)

## 2. Run the Phase 2 Migration

Run [`migrations/20261222000000_phase2_sharing_sync.sql`](./migrations/20261222000000_phase2_sharing_sync.sql) in either:

- **SQL Editor** in the Supabase Dashboard (paste the whole file and click **Run**), or
- **Supabase CLI**: `supabase db push`

The migration creates:
- Non-exposed `private` schema with non-recursive `SECURITY DEFINER` RLS helper functions and triggers.
- Tables in `public`: `teams`, `team_members`, `team_invites`, `players`, `hero_stats`, `matches`, `match_picks` (with RLS enabled on all 7 and zero `anon` grants).
- Server-assigned `updated_at` triggers so client clock skew cannot break last-write-wins (LWW) sync.
- Composite foreign keys preventing cross-team `player_id` / `match_id` references.
- Narrow RPCs: `join_team_by_share_token`, `claim_pending_invites`, `rotate_team_share_token`, `get_team_membership`.
- Idempotent Realtime publication registration for `teams`, `players`, `hero_stats`, `matches`, and `match_picks`.

## 3. Enable Auth Providers

In **Authentication** -> **Providers / Settings**:

1. **Enable Anonymous Sign-Ins** (required for zero-signup `link_viewer` share links; anonymous sessions receive the `authenticated` Postgres role with `is_anonymous = true` and are blocked from editing, owning, or joining `link_editor` links).
2. Configure **Email** (Magic Link / OTP or password) and optionally **Google OAuth** for owners, invited members, and `link_editor` editors.
3. Add your app URLs to **Authentication** -> **URL Configuration** -> **Redirect URLs** (e.g., `http://localhost:5173/**`, your production domain, and any Capacitor deep link).

## 4. Check Data API Exposure

In **Integrations / Project Settings** -> **Data API**:

- Confirm `public` is exposed and `private` is **NOT** exposed.
- Tables already include explicit `GRANT`s to `authenticated` (and `REVOKE ALL` from `PUBLIC` and `anon`). Never grant table access to `anon` or expose the `service_role` / secret key in frontend code.

## 5. Configure Local Environment

Copy `.env.example` to `.env.local` in the repo root and fill in your values:

```env
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<your-publishable-key>
```

Never commit `.env.local`.

## 6. Run the RLS Smoke Checks

Paste [`tests/rls_smoke_check.sql`](./tests/rls_smoke_check.sql) into the Supabase SQL Editor and click **Run**. It executes inside a transaction ending in `ROLLBACK` and asserts private isolation, viewer write rejection, anonymous editor rejection, revoked token denial, owner-field protection, cross-team FK rejection, and `anon` revocation.

## Security Note: `teams.share_token`

`teams.share_token` stays on `public.teams` to match the Phase 2 sync contract with zero schema drift. Mutations to `owner_id`, `share_mode`, `share_token`, `share_token_version`, and `deleted_at` are blocked for non-owners by `private.guard_team_owner_fields()`. If you later want even invite-only viewers to never read `share_token` via PostgREST, move `share_token` into an owner-only `public.team_share_links` table and fetch it solely through `rotate_team_share_token` / an owner-only RPC.
