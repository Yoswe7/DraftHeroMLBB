# mlbb-scout — Design Document

**Date:** 2026-12-22
**Status:** Ready for user approval (builder check complete)

## Intent and the Why

`mlbb-scout` is a Mobile Legends: Bang Bang (MLBB) tournament scouting app. Its user prepares for matches by recording enemy teams, player roles, best heroes, match history, and notes, and then uses the app **live during the ban/pick draft phase** to instantly see each enemy player's hero pool along with their **pick rate** and **win rate**.

Tournament venues frequently have weak or unstable mobile signal/Wi-Fi. The app must feel instant with no lag even on poor connections or completely offline, start as a web app, and later wrap cleanly into an offline Android mobile app. Scouting data is private by default, with an option to share specific teams as a live shared database using Google Docs-style access permissions (`Viewer` vs. `Editor`).

## Goals

- **Zero-lag offline-first experience:** Every read, search, edit, and live draft interaction runs locally against IndexedDB so the UI responds in milliseconds regardless of network quality.
- **Fast manual data entry:** Primary workflow is typing enemy info quickly with a bundled offline MLBB hero roster (autocomplete, role tags, no remote image dependency required to work offline).
- **Accurate, flexible hero pool stats:** Show pick rate and win rate per player/hero, supporting both quick manual summary entries (e.g., from a player profile) and individual match logs.
- **Live Draft Mode:** Stripped-down, glanceable screen designed for the ban/pick timer—showing the full enemy hero pool sorted by pick rate / win rate, with instant local ban/pick dimming and one-tap reset.
- **Private by default, Google Docs-style live sharing:** Solo users need zero account setup. When sharing is enabled (via Supabase), team owners can share individual enemy team sheets with `Viewer` (read-only) or `Editor` (read/write) access via share link or invite, synced live in the background.
- **Smooth Web → Android transition:** Built as an installable PWA on the existing React 19 + Vite 8 + Tailwind v4 stack, ready to wrap with Capacitor into an offline Android APK without rewriting app code.
- **Clean hook for future AI screenshot import:** Keep an isolated, disabled-by-default adapter boundary so screenshot-to-stats parsing can be added later with an optional API key without complicating or slowing down the core offline app.

## Non-Goals

- **No automatic scraping of MLBB servers or third-party sites** (keeps the app offline-capable, reliable, and free of fragile scrapers).
- **No full CRDT / character-by-character collaborative text editing** (Google Docs-style *access levels*—private/viewer/editor—and live record syncing are in scope; simultaneous Google-Docs-cursor editing inside one sentence is not).
- **No built-in AI API key or mandatory cloud backend** for core solo usage.
- **No tournament bracket generator, scrim scheduler, or live game telemetry** in v1.
- **No native Kotlin/Java rewrite** when moving to Android (Capacitor wraps the web bundle).

## Anti-Goals (Failure Modes Even If It Technically Works)

- Waiting on a network request or spinner before showing a team, opening Live Draft, or toggling a hero banned/picked.
- Reloading entire teams or downloading large assets on weak signal, causing lag or data drain.
- Losing offline edits when a player closes the tab, refreshes, or reconnects to venue Wi-Fi.
- Requiring login or Supabase setup before someone can scout their first enemy team locally.
- Accidentally leaking a private team sheet through a permissive Supabase policy.
- Bloating the Live Draft screen with heavy charts, animations, or deep menus during a short ban/pick timer.

## Constraints

- **Existing repository stack (`d:\mlbb-scout`):** React 19.3, Vite 8.3, Tailwind CSS 4.3 (`@tailwindcss/vite` installed, not yet wired in `vite.config.js`), `@supabase/supabase-js` 2.119, `lucide-react`, `recharts`, `oxlint`.
- **Target devices:** Desktop/laptop browsers for prep, mobile browsers (and later Android APK via Capacitor) for live draft use on mid/budget phones.
- **Network conditions:** Must remain fully functional offline and fast on weak/intermittent 3G/venue Wi-Fi.
- **No existing app code or git history yet:** Starting from the blank Vite template.

## Approaches Considered

### 1. Local-first PWA (IndexedDB via Dexie) + Optional Supabase Sync → Capacitor Android *(Chosen)*
- **How it works:** All scouting data lives in IndexedDB (wrapped by Dexie). UI always reads/writes locally for instant response. An optional sync layer talks to `@supabase/supabase-js` (Auth + Postgres + RLS + Realtime) using a small offline outbox queue that pushes/pulls only changed records (`updated_at`) when connected. PWA service worker caches the app shell and bundled hero data offline. Capacitor wraps `dist/` for Android later with zero rewrite.
- **Trade-offs:** Slightly more upfront design for the local ↔ cloud outbox and last-write-wins merge logic, plus Supabase setup when turning on sharing. Huge win: zero lag on weak signal, instant offline solo use with no login, clean Android upgrade path, reuses every installed dependency.

### 2. Supabase-first Webapp + Read Cache → Capacitor Android *(Rejected)*
- **How it works:** Supabase Postgres is the single source of truth; client caches last-fetched reads for offline viewing.
- **Trade-offs:** Simpler initial data layer, **but** lags on weak signal, requires login and cloud config even for private solo scouting, and makes full offline editing on Android harder to retrofit later.

### 3. Local-first + Dedicated Sync Engine (PowerSync / RxDB) *(Rejected)*
- **How it works:** Full Postgres-sync or CRDT engine on top of React + Vite + Capacitor.
- **Trade-offs:** Stronger concurrent conflict resolution, **but** adds extra external infrastructure, larger bundle size (slower on budget Android devices), and steeper setup complexity than tournament scouting needs.

## Decisions Made (and Proposed Defaults)

### User-Decided
- MLBB tournament scouting app focused on enemy teams, best heroes, data, and notes.
- Two main usage moments: **pre-match scouting** and **live draft phase** (viewing full enemy hero pool with pick rate & win rate).
- **Manual typing** is primary; **AI screenshot import** is an optional future add-on.
- **Private by default**, with option to share as a **live shared database** using **Google Docs-style access levels** (`Viewer` / `Editor`).
- **Webapp first**, transitioning later to an **offline Android mobile app**.
- **Lowest lag & weak-signal resilience** is the top technical priority (Option 1 chosen).

### Our Calls (Proposals — User Can Adjust)
1. **Language:** Stay in JavaScript (matching the existing Vite React template) or use TypeScript? *Call:* Keep JS/JSX with JSDoc types for core data/sync modules to match the existing scaffold and move fast without migration churn (builder can stay JS cleanly).
2. **Local DB:** `dexie` (tiny, battle-tested IndexedDB wrapper with live reactive queries via `dexie-react-hooks`).
3. **Hero roster:** Bundle a static JSON file of MLBB heroes (id, name, roles, lane hints) inside the app so autocomplete and filtering work instantly offline with zero external fetches. Use clean local role/initials badges rather than hotlinked remote hero portraits (so nothing breaks or stalls offline; optional cached portraits can come later).
4. **Pick Rate & Win Rate data entry (hybrid model):** Support both:
   - **Quick summary stats** per player-hero (`gamesPlayed`, `wins`, optional `note`/`priority`) — ideal for typing directly from an MLBB profile or tournament sheet.
   - **Match logs** per team (`matchDate`, `opponentNote`, `result`, `side`, `bans`, player picks with hero + optional KDA/notes).
   - **Display formula (avoiding double counting):**
     - Each player-hero entry stores optional manual summary baseline (`manualGames`, `manualWins`).
     - Match logs add logged appearances (`loggedGames`, `loggedWins`).
     - **Total hero games** = `manualGames + loggedGames`; **Total hero wins** = `manualWins + loggedWins`.
     - **Win rate** = `totalWins / totalGames` (shown as `—` if 0 games).
     - **Pick rate** = `totalHeroGames / totalPlayerGames` where `totalPlayerGames` is either the sum of that player's hero games or an explicit player `totalGamesOverride` (if the user knows the player's total games across heroes they didn't log yet). UI shows the underlying sample size (e.g., `75% WR (6/8)`) so small samples aren't misleading.
5. **Sync unit & conflict strategy:** Share at the **Team** level (each enemy team scout sheet is like one Google Doc). Use UUID primary keys, `updatedAt` (UTC ISO timestamp + client update clock), and `deletedAt` soft-delete tombstones. Conflicts resolve via simple per-record **last-write-wins** (comparing server-assigned `updated_at` on sync). Outbox sends **small delta payloads** only—never re-uploads an entire team on a single tap.
6. **Sharing mechanics (Google Docs-style, Phase 2):**
   - **Private** (default): Stored locally on device (`shareMode: 'private'`). Signing in to Supabase does **not** auto-upload existing local teams—each team stays strictly local until the owner explicitly opts it into cloud/sharing.
   - **Cloud private:** Synced across the owner's own devices only (`shareMode: 'cloud_private'`).
   - **Link sharing toggle:** Owner can enable a share link for a team with role `viewer` or `editor` (generates/revokes an unguessable token + increments `shareTokenVersion`).
     - **Viewers (`link_viewer`):** Can open the link with **no sign-in required** via a Supabase Anonymous Auth session created silently when joining, then scoped to that team by a `SECURITY DEFINER` join RPC. Standard `auth.uid()` RLS and Realtime work cleanly without opening `teams` to public `SELECT`.
     - **Editors (`link_editor`):** Must sign in (email/Google) before editing so edits are attributed to an account and cleanly revocable. *(If the user later prefers zero-signup editing too, the same anonymous-session join RPC can allow it.)*
   - **Named invites (email):** Pre-authorized in a `team_invites` table matched on verified Supabase Auth email when the recipient signs in—no custom SMTP/outbound email server needed in v1; owner sends the invite link directly.
   - **Revocation / downgrade safety:** `team_members` records `accessSource` (`invite` | `share_link`) and `tokenVersion`. Regenerating or revoking a share token invalidates all `share_link`-sourced access immediately on the server. On the client, any 401/403 or revoked response stops syncing immediately and marks the sheet disconnected (never silently wiping a cached team mid-tournament); if the user had unsynced offline edits, they are preserved by forking into a private local copy.
   - Access checks are enforced in Supabase **Row Level Security (RLS)** policies—never only in the UI.
   - When the app opens a shared team link on weak signal, it saves a local copy immediately after the first fetch so subsequent Live Draft opens stay instant and offline.
7. **Live Draft state:** Draft bans/picks during a live series are **ephemeral local state** (persisted locally in case of accidental refresh, with a one-tap Reset Draft button) and do not spam the network during the timer.
8. **Weak-signal UX & performance budgets:**
   - **Instant local render** from IndexedDB on app launch; network sync starts asynchronously after first paint.
   - **Tiny sync indicator** (dot/badge: `Local only` · `Synced` · `Offline — X queued` · `Syncing…`) — never a blocking modal or spinner.
   - **Adaptive/throttled Realtime:** Subscribe to Supabase Realtime only for the currently open shared team; fall back silently to periodic delta pull when reconnecting (`online` event / visibility change). Pause noisy retries with exponential backoff on flaky signal.
   - **No heavy animations or chart rendering on Live Draft** (`recharts` is only lazy-loaded on Pre-Match Team Analytics views so the main/draft bundle stays lean and fast on budget Android phones).
9. **Backup / Portability:** Include JSON export/import for any team (or all local data) in Phase 1 so users can back up or move data even without configuring Supabase.

## Core Data Model

Every synced entity includes: `id` (UUID v4), `teamId` (UUID, FK for scoping RLS & sync), `createdAt`, `updatedAt`, `deletedAt` (nullable tombstone), and local-only `syncState` (`local` | `pending` | `synced`).

- **teams**: `id`, `name`, `region` (optional), `tag` (short code, optional), `notes`, `ownerId` (nullable until signed in), `shareMode` (`private` | `cloud_private` | `link_viewer` | `link_editor`), `shareToken` (nullable unique token when link sharing enabled), `shareTokenVersion` (int, incremented on regenerate/revoke).
- **team_members** *(Supabase sharing table)*: `teamId`, `userId`, `email` (nullable for anonymous link viewers), `role` (`owner` | `editor` | `viewer`), `accessSource` (`owner` | `invite` | `share_link`), `tokenVersion` (nullable int, matches `teams.shareTokenVersion` for link-based access), `joinedAt`.
- **team_invites** *(Supabase sharing table)*: `id`, `teamId`, `email` (lowercased), `role` (`editor` | `viewer`), `invitedBy`, `createdAt`, `acceptedAt` (nullable). Matched automatically on verified email sign-in; no outbound email server required in v1.
- **players**: `id`, `teamId`, `ign` (in-game name), `lane` (`EXP` | `Jungle` | `Mid` | `Gold` | `Roam` | `Sub`), `totalGamesOverride` (nullable int), `notes`, `sortOrder`.
- **hero_stats**: `id`, `teamId`, `playerId`, `heroId`, `manualGames`, `manualWins`, `comfortTier` (optional: `signature` | `comfort` | `pocket`), `note`.
- **matches**: `id`, `teamId`, `playedAt`, `opponentLabel`, `result` (`win` | `loss` — **always from the scouted team's perspective**, so both scrims vs. us and VODs vs. other teams compute enemy hero win rates accurately), `side` (`blue` | `red` | `unknown` — scouted team's side), `scoutedBans` (array of `heroId`), `opponentBans` (array of `heroId`), `notes`.
- **match_picks**: `id`, `teamId`, `matchId`, `playerId`, `heroId`, `kills`, `deaths`, `assists` (all KDA optional), `notes`.
- **draft_state** *(local-only, never synced)*: `teamId`, `bannedHeroIds`, `ourPickedHeroIds`, `enemyPickedHeroIds`, `updatedAt`. (Team-scoped by `heroId` so flex picks highlight across every enemy player who plays them; mutually exclusive per hero.)
- **sync_outbox** *(local-only)*: `id`, `entityType`, `entityId`, `teamId`, `operation` (`upsert` | `delete`), `payload`, `createdAt`, `retryCount`, `lastError`.
- **sync_cursors** *(local-only)*: `teamId`, `lastPulledAt`.

## Screens & Flows

1. **Teams List (Home):**
   - Search/filter teams, badge showing `Local` vs `Shared (Owner / Editor / Viewer)` + sync dot.
   - Quick actions: `+ New Team`, open **Live Draft** directly on a team, Import JSON backup.
   - Subtle banner/button in header to sign in & enable cloud sharing (hidden/non-intrusive if offline or Supabase env vars aren't configured).
2. **Team Scouting View (Pre-Match):**
   - Tabs: **Roster & Hero Pools** | **Match Log** | **Analytics** (lazy-loaded `recharts`) | **Notes & Bans** | **Share**.
   - Roster tab: 5 lane slots (+ subs), quick-add player, inline hero entry with offline autocomplete, quick `+1W / +1L` tap counters for fast live updates, and direct edit of `manualGames` / `manualWins` + comfort badge.
   - Match Log tab: Fast match entry form (result, side, bans, 5 player picks) that immediately updates all hero pick rates and win rates across the app.
   - Share tab (Google Docs-style): Toggle Private / Anyone with link (`Viewer` or `Editor`) + Copy Link / Regenerate Link + Invite by Email with role dropdown (`Viewer` / `Editor` / `Remove`). Read-only users (`Viewer`) see disabled edit controls and a clear `View only` pill.
3. **Live Draft Mode:**
   - Designed for speed and high contrast on mobile and laptop screens during the ban/pick timer.
   - Shows all 5 enemy players (compact stacked cards on phone, 5-column or 2-row grid on desktop), each listing their **entire hero pool** sorted by pick rate (toggleable sort: Pick Rate / Win Rate / Games).
   - Each hero row shows: Hero name + role/initials badge, **Pick %**, **WR %**, sample `(W/G)`, and quick tap actions for **BAN** (dimmed + strikethrough/rose tag), **OURS** (denied by our team's pick, dimmed + cyan tag), and **ENEMY** (highlighted/amber tag). Toggles are team-wide so flex picks update across every enemy player who plays them.
   - Global quick-search bar at the top to jump/filter a hero across all 5 enemy players instantly (e.g., typing "fan" highlights Fanny on every player who plays it).
   - One-tap `Reset Draft` button. Zero network calls during draft.
4. **Settings / Data & Optional Screenshot Import Hook:**
   - Export/Import full JSON backup, manage local hero roster version, sign in/out of Supabase, status of offline cache & queued edits.
   - Disabled placeholder slot / adapter contract (`parseDraftScreenshot(imageFile, config)`) for future optional AI API integration.

## Security & Access Control (Supabase Phase)

- Supabase client is only initialized when `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are provided; without them, the app runs seamlessly in pure offline/local mode.
- Every Supabase table (`teams`, `team_members`, `team_invites`, `players`, `hero_stats`, `matches`, `match_picks`) has **Row Level Security (RLS)** enabled:
  - **Owner:** full read/write/delete and sharing management.
  - **Editor** (authenticated via `team_members` with `role = 'editor'` and, if `accessSource = 'share_link'`, matching current `shareTokenVersion`): read/write scouting entities, cannot change ownership or revoke other editors.
  - **Viewer** (authenticated or anonymous session via `team_members` with `role = 'viewer'` and, if `accessSource = 'share_link'`, matching current `shareTokenVersion`): read-only access; all writes rejected by Postgres.
  - **Private / cloud_private teams:** accessible only by `ownerId`.
- Share link joining uses a narrow `SECURITY DEFINER` Postgres function (RPC) that validates `shareToken`, requires non-anonymous auth for `link_editor`, inserts/updates a `team_members` row stamped with `accessSource = 'share_link'` and the current `shareTokenVersion`, and avoids opening `teams` to broad public `SELECT`.
- Never expose service-role keys in client code; only the public anon key is used.
- For the future AI screenshot import option, any user-provided API key stays in local device storage only (never synced to Supabase) or calls a user-deployed Edge Function.

## Webapp → PWA → Offline Android Transition

1. **PWA (Phase 1):** Add `vite-plugin-pwa` (`registerType: 'prompt'` so updates never reload mid-draft, Workbox precache for app shell, CSS/JS including lazy chunks, icons, bundled hero JSON) + web app manifest (`display: standalone`, portrait/responsive orientation, offline fallback). Call `navigator.storage?.persist?.()` quietly on boot to reduce mobile eviction risk. Verify true offline reload across all routes including lazy-loaded `AnalyticsTab`.
2. **Capacitor Android (Phase 3):** Add `@capacitor/core`, `@capacitor/cli`, `@capacitor/android`. Point `webDir` to `dist/`. Reuse the exact same React app and IndexedDB storage layer (optional swap to `@capacitor-community/sqlite` only if very large datasets ever require it). Native share/file picker plugins can be added later for JSON backups and optional screenshot import.

## Target Scope for the First Plan

**Phase 1 only** — build the complete offline-first webapp/PWA first so it can be used immediately on desktop and mobile with zero lag and no Supabase setup required. All entities, UUID keys, tombstones, `syncState`, and repository interfaces are designed from day one so Phase 2 (Supabase sync/sharing) and Phase 3 (Capacitor Android) plug in cleanly without rewriting Phase 1.

## Phased Milestones

1. **Phase 1 — Offline-First Webapp / PWA (Usable Immediately):**
   - Wire `@tailwindcss/vite` in `vite.config.js`, add PWA manifest + service worker.
   - Build bundled MLBB hero roster JSON + Dexie database + stat calculation engine (unit tested).
   - Build Teams List, Pre-Match Scouting (Roster/Hero Pools, Match Log, lazy Analytics, Notes), Live Draft Mode (instant search, sort, BAN/PICK dimming, Reset), JSON Export/Import.
   - Apply `impeccable` + `modern-web-guidance` + `vercel-react-best-practices` for a crisp, high-contrast esports-utility UI (fast on mobile, clean dark theme).
2. **Phase 2 — Live Shared Database & Google Docs-Style Permissions:**
   - Supabase SQL migration (tables, indexes, RLS policies, `updated_at` triggers, share-link join RPC).
   - Outbox delta sync engine + exponential backoff + Realtime listener for active shared team + subtle sync badge.
   - Auth flow (magic link / email+password — optional, only needed to share) and Share tab UI (`Private` / `Link Viewer` / `Link Editor` / email invites).
3. **Phase 3 — Offline Android App (Capacitor):**
   - Initialize Capacitor Android wrapper pointing at `dist/`, verify offline launch, back-button behavior, safe-area insets, and APK build.
4. **Phase 4 (Optional Future) — AI Screenshot Import:**
   - Plug in a separate adapter module using the user's own API key (or Edge Function) to draft pre-filled hero stats for review before saving locally.

## Verification Strategy

- **Unit tests (Vitest):** Hero stat aggregation (manual + match log, zero-game edge cases, `totalGamesOverride`, pick rate & win rate rounding), JSON import/export validation, sync outbox ordering / conflict resolution (last-write-wins + tombstone handling).
- **Offline & performance checks:** Production build (`vite build`), serve via `vite preview`, verify service worker caches app shell & hero JSON, reload with network disabled, confirm Live Draft renders and toggles ban/pick with zero console errors or network requests.
- **Supabase RLS tests (Phase 2):** Verify `viewer` cannot insert/update/delete, non-members cannot read private teams, revoked share token immediately loses access, offline edits sync cleanly after reconnect.
- **Lint & build:** `npm run lint` and `npm run build` pass cleanly.

## Left to the Builder

- Exact visual palette, spacing tokens, and typography (aim for sharp, high-contrast dark esports-utility look optimized for glanceable draft reading and large tap targets on mobile).
- Exact folder structure under `src/` (keep `data/`/`db/`, `domain/` pure stat & sync logic, `sync/` Supabase adapter, `features/` screens, and `adapters/screenshotImport.js` stub cleanly separated).
- Choice of Vitest config and minimal helper libraries if needed (avoid heavy state management—React state + Dexie `useLiveQuery` keeps bundle tiny).
- Exact MLBB hero roster list population (include current MLBB heroes with id, name, roles, and lane hints; make it easy to update a single JSON file on new hero patches).
- Exact Supabase migration setup (provide SQL migration file in `supabase/migrations/` so the user can apply it directly when ready).
