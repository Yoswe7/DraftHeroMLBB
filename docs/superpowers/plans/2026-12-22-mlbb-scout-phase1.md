# mlbb-scout Phase 1 (Offline-First Webapp / PWA) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build Phase 1 of `mlbb-scout` as a zero-lag, offline-first MLBB tournament scouting webapp/PWA with pre-match scouting, hybrid manual + match-log hero pool stats, Live Draft mode, and JSON backup/restore—with a data layer ready for Phase 2 Supabase sync and Phase 3 Capacitor Android.

**Architecture:** React 19 + Vite 8 + Tailwind CSS v4 with Dexie (IndexedDB) as the single local source of truth so every read, search, edit, and Live Draft toggle completes in milliseconds with zero network calls. Pure domain modules (`src/domain/`) handle stat aggregation and backup validation independently of React/Dexie so they are fast to unit-test. Hash-based routing keeps navigation offline-safe and ready for Capacitor Android WebView later. `recharts` is strictly lazy-loaded on the Analytics tab so the main and Live Draft bundles stay lean on budget phones.

**Tech Stack:** React 19.3, Vite 8.3, Tailwind CSS 4.3 (`@tailwindcss/vite`), Dexie + `dexie-react-hooks`, `vite-plugin-pwa`, `lucide-react`, `recharts` (lazy-loaded), Vitest + `fake-indexeddb`, `oxlint`.

**Spec:** `docs/superpowers/specs/2026-12-22-mlbb-scout-design.md`

## Global Constraints

- Stack floor: React `19.3.x`, Vite `8.3.x`, Tailwind CSS `4.3.x`, JavaScript/JSX with JSDoc types (no TypeScript migration in Phase 1).
- Local-first rule: Every UI read, write, search, and Live Draft ban/pick toggle hits IndexedDB only; no login or Supabase env vars required to run Phase 1.
- Bundled offline hero roster: Zero hotlinked remote hero portraits—use local initials/role badges so nothing stalls or breaks offline.
- Match perspective rule: `matches.result` (`win` | `loss`), `side`, `scoutedBans`, and `opponentBans` are **always from the scouted enemy team's perspective**.
- Sync-readiness rule: Every synced entity (`teams`, `players`, `hero_stats`, `matches`, `match_picks`) includes `id` (UUID v4), `teamId`, `createdAt`, `updatedAt`, `deletedAt` (nullable tombstone), and local `syncState` (`'local' | 'pending' | 'synced'`).
- Performance rule: Never import `recharts` into the main bundle or `LiveDraftPage.jsx`—lazy-load `AnalyticsTab.jsx` via `React.lazy`.
- Copy & accessibility: High-contrast dark esports-utility theme, `tabular-nums` for percentages and counts, touch targets ≥ 40px on mobile Live Draft buttons, show sample size `(W/G)` alongside every win rate.

## Review Focus

1. **Match edits and deletes accurately recalculate hero stats** — editing or soft-deleting a match removes its old `match_picks` from `loggedGames`/`loggedWins` without altering `manualGames`/`manualWins` or producing negative counts (pinned in Task 3).
2. **Invalid or over-clamped manual hero stats (`manualWins > manualGames`, negative numbers, `NaN`)** — clamped cleanly on save and computation so win rate never exceeds `100%` or displays `NaN%` (pinned in Task 2).
3. **Corrupt, wrong-version, partial, or orphaned JSON backup import** — rejected cleanly (including cross-reference checks for `teamId`, `playerId`, `matchId`) inside an atomic Dexie transaction so existing local data is untouched (pinned in Task 2 & Task 3).
4. **Re-importing an older or duplicate backup & tombstone re-add** — idempotent upsert by `id`, refuses to silently overwrite newer local edits (`incoming.updatedAt < existing.updatedAt`) unless `force: true`, preserves tombstones, and revives tombstoned `(playerId, heroId)` rows cleanly without `ConstraintError` (pinned in Task 3).
5. **`totalGamesOverride` lower than actual recorded hero games & unknown future-patch `heroId`** — pick-rate denominator uses `Math.max(totalGamesOverride, summedHeroGames)` so pick rate never exceeds `100%`, and unknown `heroId`s render cleanly via Title Case fallback (pinned in Task 2).

---

## File Structure

- `vite.config.js` — `@tailwindcss/vite` + `vite-plugin-pwa` (Workbox precache + manifest).
- `vitest.config.js` — Node test environment with `fake-indexeddb` support.
- `index.html` — viewport-fit=cover, dark background meta, title `MLBB Scout`.
- `public/pwa-192x192.png`, `public/pwa-512x512.png` — valid PNG app icons for Android PWA installability.
- `src/index.css` — Tailwind v4 `@import "tailwindcss"`, `@theme` palette tokens, safe-area & `tabular-nums` helpers.
- `src/data/heroes.json` — offline MLBB hero roster metadata (`patch`, `updatedAt`, `heroes`: `{ id, name, roles, lanes, short, aliases? }`).
- `src/data/heroes.js` — `HEROES`, `HERO_ROSTER_META`, `HERO_LANES`, `getHeroById`, `getHeroDisplay`, `matchesHeroQuery`, `searchHeroes`.
- `src/domain/types.js` — constants (`LANES`, `COMFORT_TIERS`, `SHARE_MODES`, `BACKUP_VERSION`), `createId`, `nowIso`, JSDoc types.
- `src/domain/stats.js` — pure hero pool & team summary aggregation and sorting.
- `src/domain/backup.js` — pure backup serialization & strict payload validation.
- `src/adapters/screenshotImport.js` — disabled-by-default Phase 4 adapter contract.
- `src/db/schema.js` — Dexie schema (`mlbb_scout_db`) & factory `createScoutDb(name)`.
- `src/db/repository.js` — CRUD, tombstones, `+1W/+1L` deltas, atomic match+picks saves, local `draft_state`, backup export/import.
- `src/components/HeroBadge.jsx` — offline initials/role badge.
- `src/components/HeroAutocomplete.jsx` — fast keyboard/touch offline hero picker.
- `src/components/SyncStatusPill.jsx` — subtle `Local only` / `Offline` / `Synced` / `Pending` status pill.
- `src/features/teams/TeamsPage.jsx` — home list, search, quick Live Draft button, new team creation, backup import trigger.
- `src/features/team/TeamPage.jsx` — pre-match shell + tabs + Live Draft CTA.
- `src/features/team/RosterTab.jsx` — lane slots, inline hero entry, `+1W/+1L`, manual stat editing, comfort badges.
- `src/features/team/MatchLogTab.jsx` — scouted-team-perspective match logger & history list.
- `src/features/team/AnalyticsTab.jsx` — lazy-loaded `recharts` analytics charts.
- `src/features/team/NotesBansTab.jsx` — team notes + derived priority ban list.
- `src/features/team/ShareTab.jsx` — Phase 1 honest local-only + JSON share export view (Phase 2 cloud preview).
- `src/features/draft/LiveDraftPage.jsx` — zero-network glanceable ban/pick screen with search, sort, dimming, reset.
- `src/features/settings/SettingsPage.jsx` — full JSON backup/restore, storage stats, hero count, optional AI screenshot slot.
- `src/App.jsx` — lightweight hash router + ErrorBoundary + online/offline status listener.
- `src/main.jsx` — app mount + PWA service worker registration.

---

### Task 1: Project Foundation, Tailwind v4, PWA & Test Harness

**Files:**
- Modify: `package.json`, `vite.config.js`, `index.html`, `src/index.css`
- Create: `vitest.config.js`, `public/pwa-192x192.png`, `public/pwa-512x512.png`

**Interfaces:**
- Consumes: existing template in `d:\mlbb-scout`.
- Produces: working `npm test` (Vitest), Tailwind v4 `@theme` design tokens, PWA manifest & Workbox service worker config, PNG icons.

- [ ] **Step 1: Initialize git repo (if absent) and install Phase 1 dependencies**
  - Run: `if (!(Test-Path .git)) { git init }; npm install dexie dexie-react-hooks; npm install -D vite-plugin-pwa vitest fake-indexeddb`
  - Expected: exit code 0, dependencies added to `package.json`.

- [ ] **Step 2: Add `"test": "vitest run"` and `"test:watch": "vitest"` scripts to `package.json`**

- [ ] **Step 3: Create `vitest.config.js`**
  - Configure Vitest with `environment: 'node'`, `globals: true`, and `include: ['src/**/*.test.js']`.

- [ ] **Step 4: Generate crisp `public/pwa-192x192.png` and `public/pwa-512x512.png`**
  - Generate valid minimal RGBA PNGs (dark slate background `#0b1120` with crisp cyan `#22d3ee` diamond/shield emblem) using a one-off Node `zlib` script (no extra image packages), then delete the temporary script.

- [ ] **Step 5: Update `vite.config.js`**
  - Wire `tailwindcss()` from `@tailwindcss/vite`, `react()`, and `VitePWA(...)` with:
    - `registerType: 'prompt'` (never auto-reload mid-draft; surface an optional update pill in Teams/Settings)
    - `manifest`: `name: 'MLBB Scout'`, `short_name: 'MLBB Scout'`, `display: 'standalone'`, `theme_color: '#0b1120'`, `background_color: '#0b1120'`, `icons` pointing to `/pwa-192x192.png` and `/pwa-512x512.png` (`purpose: 'any maskable'`)
    - `workbox`: `globPatterns: ['**/*.{js,css,html,ico,png,svg,json,woff2}']`, `navigateFallback: 'index.html'`, `cleanupOutdatedCaches: true`.

- [ ] **Step 6: Update `index.html`**
  - Set `<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />`, `<meta name="theme-color" content="#0b1120" />`, `<title>MLBB Scout</title>`, link `/pwa-192x192.png` as apple-touch-icon, and apply dark body class/background to prevent white flash on launch.

- [ ] **Step 7: Replace `src/index.css` with Tailwind v4 theme tokens**
  - `@import "tailwindcss";`
  - Define `@theme` colors: `--color-canvas: #0b1120`, `--color-surface: #111a2e`, `--color-surface-raised: #17233b`, `--color-border-subtle: #24324d`, `--color-accent: #22d3ee`, `--color-win: #34d399`, `--color-loss: #f87171`, `--color-pick: #fbbf24`, `--color-muted: #94a3b8`.
  - Add base dark styling, `tabular-nums` helper, safe-area padding helpers (`pt-safe`, `pb-safe`), and delete unused template `src/App.css`.

- [ ] **Step 8: Verify setup**
  - Run: `npm run lint; npm run build`
  - Expected: both exit 0 and `dist/` contains `manifest.webmanifest` and `sw.js`.

- [ ] **Step 9: Commit**
  - `git add -A && git commit -m "chore: wire tailwind v4, pwa, vitest, and dexie"`

---

### Task 2: Offline Hero Roster & Pure Domain Layer (Stats + Backup + Stub)

**Files:**
- Create: `src/data/heroes.json`, `src/data/heroes.js`, `src/domain/types.js`, `src/domain/stats.js`, `src/domain/backup.js`, `src/adapters/screenshotImport.js`
- Test: `src/domain/stats.test.js`, `src/domain/backup.test.js`, `src/data/heroes.test.js`

**Interfaces:**
- Consumes: none.
- Produces:
  - `src/data/heroes.js`: `HEROES` (array of `{ id, name, roles, lanes, short, aliases }`), `HERO_ROSTER_META` (`{ patch, updatedAt }`), `getHeroById(id)`, `getHeroDisplay(id)` (safe Title Case fallback for unknown future-patch IDs), `matchesHeroQuery(heroOrId, query)`, `searchHeroes(query, limit = 12)`.
  - `src/domain/types.js`: `LANES` (`['EXP', 'Jungle', 'Mid', 'Gold', 'Roam', 'Sub']`), `COMFORT_TIERS` (`['signature', 'comfort', 'pocket']`), `SHARE_MODES` (`['private', 'cloud_private', 'link_viewer', 'link_editor']`), `BACKUP_VERSION` (`1`), `createId()`, `nowIso()`, `clampNonNegativeInt(value)`.
  - `src/domain/stats.js`:
    - `computePlayerHeroPool(player, heroStats, matches, matchPicks)` → `{ totalGames, summedHeroGames, usedOverride, heroes: Array<{ heroId, statId, manualGames, manualWins, loggedGames, loggedWins, totalGames, totalWins, winRate, pickRate, comfortTier, note }> }`
    - `computeTeamSummary(players, heroStats, matches, matchPicks)` → `{ matchCount, wins, losses, topHeroes, topScoutedBans, topOpponentBans }`
    - `sortHeroPool(entries, sortBy)` (`'pickRate' | 'winRate' | 'games'`)
  - `src/domain/backup.js`:
    - `buildBackupPayload({ teams, players, hero_stats, matches, match_picks })` → `{ app: 'mlbb-scout', version: 1, exportedAt, data: { teams, players, hero_stats, matches, match_picks } }`
    - `validateBackupPayload(raw)` → `{ ok: true, payload }` | `{ ok: false, error }`
  - `src/adapters/screenshotImport.js`: `isScreenshotImportConfigured()`, `parseDraftScreenshot(imageFile, config)`.

- [ ] **Step 1: Write failing tests in `src/data/heroes.test.js`, `src/domain/stats.test.js`, and `src/domain/backup.test.js`**
  - `heroes.test.js`:
    - Roster has ≥ 120 unique hero IDs, valid `HERO_ROSTER_META` (`patch`, `updatedAt`), every entry has non-empty `id`, `name`, `roles`, `lanes`, `short`.
    - `getHeroById('fanny')?.name === 'Fanny'`; unknown ID returns `null`.
    - `getHeroDisplay('new-patch-hero')` returns `{ id: 'new-patch-hero', name: 'New Patch Hero', short: 'NP', isUnknown: true }` (never throws). *(Review Focus #5)*
    - `searchHeroes('yz')` returns Yu Zhong first, `'bene'` returns Benedetta, `'haya'` returns Hayabusa, `'fan'` returns Fanny; empty query returns limited list.
  - `stats.test.js`:
    - Combines `manualGames`/`manualWins` + `match_picks` from non-deleted `matches` using **scouted team perspective** (`match.result === 'win'`).
    - Excludes soft-deleted (`deletedAt != null`) `heroStats`, `matches`, and `matchPicks`.
    - Zero-game entry returns `winRate: null` and `pickRate: null` (never `NaN`).
    - Clamps `manualWins > manualGames` and negative numbers so `winRate <= 1` and counts are non-negative.
    - `totalGamesOverride` larger than summed hero games lowers pick rate accurately (`usedOverride: true`).
    - `totalGamesOverride` smaller than summed hero games falls back to `summedHeroGames` so `pickRate <= 1` (`usedOverride: false`). *(Review Focus #5)*
    - `sortHeroPool` orders correctly by `'pickRate'`, `'winRate'` (nulls last), and `'games'`, breaking ties by games desc then heroId asc.
    - `computeTeamSummary` aggregates team match W/L and top `scoutedBans` / `opponentBans` frequencies.
  - `backup.test.js`:
    - Round-trip `buildBackupPayload` → `validateBackupPayload` returns `{ ok: true }`.
    - Rejects non-JSON/null, wrong `app`, unsupported `version`, missing required `data` arrays, records missing `id` or `teamId`, invalid `matches.result` values.
    - Rejects orphaned child records: `players` referencing missing `teamId`, `hero_stats` referencing missing `playerId`/`teamId`, `match_picks` referencing missing `matchId`/`playerId`/`teamId`. *(Review Focus #3)*

- [ ] **Step 2: Run tests to verify failure**
  - Run: `npm test`
  - Expected: FAIL (modules not found).

- [ ] **Step 3: Create `src/data/heroes.json` (125+ current MLBB heroes with `patch`, `updatedAt`, and shorthand `aliases`) and `src/data/heroes.js`**
  - Use lowercase kebab-case `id`s (e.g., `ling`, `fanny`, `hayabusa`, `beatrix`, `mathilda`, `suyou`, `lukas`, `kalea`, `zhuxin`, `chip`, etc.).
  - Include shorthand `aliases` coaches type under draft timers (e.g., `yz`, `bene`, `haya`, `lance`, `kag`, `phov`, `math`, `bea`, `tig`, `khu`, `yss`, `xb`, `arl`, `fred`, `lapu`).
  - `matchesHeroQuery` and `searchHeroes`: prioritize exact ID/alias/name matches, then prefix matches, then substring/role/lane matches.
  - `getHeroDisplay(heroId)`: returns roster entry with `isUnknown: false`, or formats unknown `heroId` as Title Case with neutral `roles: ['Unknown']`, `short` initials, and `isUnknown: true`.

- [ ] **Step 4: Implement `src/domain/types.js`, `src/domain/stats.js`, `src/domain/backup.js`, and `src/adapters/screenshotImport.js`**
  - `parseDraftScreenshot` throws a clear `new Error('AI screenshot import is not configured yet (Phase 4 optional feature).')` when disabled.
  - All numeric sanitization uses `clampNonNegativeInt` and `Math.min(wins, games)` on computation.

- [ ] **Step 5: Run tests to verify pass**
  - Run: `npm test`
  - Expected: PASS (all unit tests in Task 2 green).

- [ ] **Step 6: Commit**
  - `git add src/data src/domain src/adapters && git commit -m "feat: add offline mlbb hero roster, stat engine, and backup validator"`

---

### Task 3: Offline Dexie Database & Repository Layer

**Files:**
- Create: `src/db/schema.js`, `src/db/repository.js`
- Test: `src/db/repository.test.js`

**Interfaces:**
- Consumes: `src/domain/types.js`, `src/domain/backup.js`.
- Produces:
  - `src/db/schema.js`: `createScoutDb(name = 'mlbb_scout_db')`, singleton `db` with tables `teams`, `players`, `hero_stats`, `matches`, `match_picks`, `draft_state`, `sync_outbox`, `sync_cursors`.
  - `src/db/repository.js`: `createRepository(scoutDb = db)` returning:
    - `createTeam({ name, tag, region, notes })` → `team`
    - `updateTeam(teamId, patch)` → `team`
    - `softDeleteTeam(teamId)` → cascades tombstone `deletedAt` to child records + removes local `draft_state`
    - `savePlayer({ id?, teamId, ign, lane, totalGamesOverride?, notes?, sortOrder? })` → `player`
    - `softDeletePlayer(playerId)` → cascades tombstone to `hero_stats` & `match_picks`
    - `upsertHeroStat({ teamId, playerId, heroId, manualGames, manualWins, comfortTier?, note? })` → `heroStat` (clamps `manualWins <= manualGames`)
    - `adjustHeroStatDelta(teamId, playerId, heroId, isWin)` → atomically increments `manualGames` (+1) and `manualWins` (+1 if `isWin`)
    - `softDeleteHeroStat(statId)`
    - `saveMatchWithPicks(matchInput, picksInput)` → Dexie transaction replacing/tombstoning removed picks on edit so edited matches never leak stale picks!
    - `softDeleteMatch(matchId)` → cascades tombstone to its `match_picks`
    - `toggleDraftBan(teamId, heroId)`, `toggleDraftOurPick(teamId, heroId)`, `toggleDraftEnemyPick(teamId, heroId)`, `resetDraftState(teamId)` (local-only, never queued to outbox; `bannedHeroIds`, `ourPickedHeroIds`, and `enemyPickedHeroIds` are mutually exclusive for any given `heroId`)
    - `exportBackupData(teamId?)` → backup payload (all teams if `teamId` omitted)
    - `importBackupData(rawJson, { force = false } = {})` → validates via `validateBackupPayload`, runs atomic Dexie transaction checking `incoming.updatedAt >= existing.updatedAt` (unless `force: true`), returns `{ ok: true, counts: { inserted, updated, skippedOlder } }` or `{ ok: false, error }`
    - `getStorageStats()` → `{ teamCount, playerCount, matchCount, heroStatCount, outboxCount }`
  - Also export default singleton `repo = createRepository(db)`.

- [ ] **Step 1: Write failing tests in `src/db/repository.test.js` using `fake-indexeddb/auto`**
  - Fresh isolated DB per test via `createScoutDb('test-' + createId())`.
  - Test `createTeam` / `updateTeam` / `softDeleteTeam` sets UUID, timestamps, `shareMode: 'private'`, `syncState: 'local'`, and cascades tombstones.
  - Test `savePlayer` + `upsertHeroStat` clamps `manualWins > manualGames` and negative numbers.
  - Test `adjustHeroStatDelta` creates missing row on first tap and increments correctly on subsequent taps.
  - Test `saveMatchWithPicks` create + **edit** (changing a player's hero pick tombstones the old pick and inserts the new one, keeping hero stats accurate) + `softDeleteMatch` (cascades tombstone to `match_picks`, leaving `manualGames`/`manualWins` untouched). *(Review Focus #1)*
  - Test `upsertHeroStat` & `adjustHeroStatDelta` **tombstone revival**: add hero → soft-delete hero → re-add same `(playerId, heroId)` revives the existing row (clears `deletedAt`, resets `manualGames`/`manualWins` cleanly, produces 1 active row and zero `ConstraintError`). *(Review Focus #4)*
  - Test `toggleDraftBan` / `toggleDraftOurPick` / `toggleDraftEnemyPick` are mutually exclusive per `heroId`; `resetDraftState` clears all three arrays.
  - Test `importBackupData` rejects corrupt/invalid/orphaned JSON without altering existing DB rows. *(Review Focus #3)*
  - Test `importBackupData` imported twice is idempotent (same counts, no duplicate records), **skips older records** when local `updatedAt` is newer (`skippedOlder > 0`) unless `{ force: true }`, and preserves tombstoned `deletedAt` rows so they don't reappear in active rosters. *(Review Focus #4)*

- [ ] **Step 2: Run tests to verify failure**
  - Run: `npm test`
  - Expected: FAIL (`src/db/schema.js` not found).

- [ ] **Step 3: Implement `src/db/schema.js` and `src/db/repository.js`**
  - Use Dexie `.version(1).stores({...})` indexing `id, teamId, deletedAt, syncState`, `playerId`, `matchId`, and **non-unique** `[playerId+heroId]` on `hero_stats`.
  - `upsertHeroStat` and `adjustHeroStatDelta` look up by `[playerId+heroId]` (preferring active row, else reviving the tombstoned row by clearing `deletedAt` and resetting stats so Phase 2 sync never creates duplicate `(playerId, heroId)` records).
  - Every `saveMatchWithPicks` and `importBackupData` runs inside `scoutDb.transaction('rw', ...)`.
  - `importBackupData` compares ISO `updatedAt` timestamps (`incoming.updatedAt >= existing.updatedAt`, or `force === true`) before calling `put`, tracking `inserted`, `updated`, and `skippedOlder`.
  - Keep a tiny helper `stampForWrite(existing, team)` setting `syncState = team.shareMode === 'private' ? 'local' : 'pending'` so Phase 2 outbox hooks directly into one place.

- [ ] **Step 4: Run tests to verify pass**
  - Run: `npm test`
  - Expected: PASS (all Task 2 + Task 3 tests green).

- [ ] **Step 5: Commit**
  - `git add src/db && git commit -m "feat: add dexie local-first database and repository layer"`

---

### Task 4: Shared UI Components, Hash Router Shell & Teams Home

**Files:**
- Create: `src/components/HeroBadge.jsx`, `src/components/HeroAutocomplete.jsx`, `src/components/SyncStatusPill.jsx`, `src/features/teams/TeamsPage.jsx`, `src/components/ErrorBoundary.jsx`
- Modify: `src/App.jsx`, `src/main.jsx`

**Interfaces:**
- Consumes: `src/data/heroes.js`, `src/db/schema.js`, `src/db/repository.js`, `src/domain/types.js`.
- Produces:
  - `HeroBadge({ heroId, size = 'md', dimmed = false })`
  - `HeroAutocomplete({ value, onSelect, placeholder, autoFocus, excludedIds = [] })`
  - `SyncStatusPill({ isOnline, outboxCount, mode = 'local' })`
  - `TeamsPage({ onOpenTeam, onOpenDraft, onOpenSettings })`
  - Hash routes in `App.jsx`: `#/` (Teams), `#/teams/:teamId` (Pre-Match Team), `#/teams/:teamId/draft` (Live Draft), `#/settings` (Settings).

- [ ] **Step 1: Build `HeroBadge.jsx` and `SyncStatusPill.jsx`**
  - `HeroBadge` uses `getHeroDisplay(heroId)` so unknown future-patch IDs render cleanly with neutral styling + initials (zero crashes, zero remote images). Known heroes get deterministic colored ring/badge from primary role (Tank/Fighter/Assassin/Mage/Marksman/Support).
  - `SyncStatusPill` shows subtle dot + compact label (`Local only`, `Offline`, `Synced`, `X queued`)—never a blocking banner/spinner.

- [ ] **Step 2: Build `HeroAutocomplete.jsx`**
  - Fast local search via `searchHeroes(query, 10)`, supports ArrowUp/ArrowDown/Enter/Escape and mobile tap targets (≥ 40px height), optional `excludedIds` indicator.

- [ ] **Step 3: Build `TeamsPage.jsx`**
  - Live reactive query via `useLiveQuery` filtering `!t.deletedAt`.
  - Search bar, `+ New Team` inline modal/panel (Name, optional Tag, Region, Notes), JSON Import button (wired to `repo.importBackupData` with clear inline error/success feedback).
  - Clean responsive card grid (1 col mobile, 2–3 cols desktop): team name, tag, player count, match count, `Local` badge, primary `Scout` click and high-contrast `Live Draft` shortcut button.
  - Empty state with one clear `+ Add first enemy team` CTA.

- [ ] **Step 4: Build `ErrorBoundary.jsx`, `App.jsx` hash router, and update `src/main.jsx`**
  - Compact top app header (`MLBB Scout` brand, `SyncStatusPill`, Settings icon) hidden or streamlined inside Live Draft for maximum screen space.
  - Track `window` `online` / `offline` events cleanly.
  - Register PWA service worker in `src/main.jsx` using `registerSW` from `virtual:pwa-register` (`onNeedRefresh` sets an app-level `updateAvailable` flag rendered as a non-intrusive `"Update available · Reload"` pill in Teams/Settings, never reloading mid-draft).
  - Call `navigator.storage?.persist?.().catch(() => {})` quietly on boot to reduce mobile IndexedDB eviction risk.
  - Lazy-load `AnalyticsTab` (in Task 5) and keep `TeamsPage` / `LiveDraftPage` instant.

- [ ] **Step 5: Verify build & lint**
  - Run: `npm test; npm run lint; npm run build`
  - Expected: exit 0.

- [ ] **Step 6: Commit**
  - `git add src/components src/features/teams src/App.jsx src/main.jsx && git commit -m "feat: add shared ui components, hash router, and teams home"`

---

### Task 5: Pre-Match Team Scouting View

**Files:**
- Create: `src/features/team/TeamPage.jsx`, `src/features/team/RosterTab.jsx`, `src/features/team/MatchLogTab.jsx`, `src/features/team/AnalyticsTab.jsx`, `src/features/team/NotesBansTab.jsx`, `src/features/team/ShareTab.jsx`

**Interfaces:**
- Consumes: `repo`, `db`, `computePlayerHeroPool`, `computeTeamSummary`, `sortHeroPool`, `HeroBadge`, `HeroAutocomplete`.
- Produces: complete Pre-Match Team scouting workspace with 5 tabs (`Roster`, `Matches`, `Analytics`, `Notes`, `Share`) and instant sticky `Live Draft` button.

- [ ] **Step 1: Build `TeamPage.jsx`**
  - Header with back link, editable team name/tag/region, prominent `Live Draft` button (`#/teams/:teamId/draft`), delete team action with inline confirm.
  - Horizontal scrollable tab bar on mobile: `Roster` | `Matches` | `Analytics` | `Notes` | `Share`.
  - Lazy-load `AnalyticsTab` with `React.lazy` + `Suspense` fallback.

- [ ] **Step 2: Build `RosterTab.jsx`**
  - Displays players grouped/ordered by lane (`EXP`, `Jungle`, `Mid`, `Gold`, `Roam`, `Sub`) with fast `+ Add Player` form.
  - Per player card: IGN, lane badge, editable `Total games override` (with helper note explaining when it's used), player notes, `+ Add Hero` inline row using `HeroAutocomplete` (direct `manualGames`, `manualWins`, `comfortTier` selector).
  - Hero pool table/rows showing `HeroBadge`, **Pick %**, **WR %**, sample `(W/G)`, comfort pill (`Signature` / `Comfort` / `Pocket`), quick `+1W` / `+1L` tap buttons (calling `repo.adjustHeroStatDelta`), inline edit for manual baseline games/wins, and remove button.

- [ ] **Step 3: Build `MatchLogTab.jsx`**
  - Explicitly states **"Match result & bans are from [Team Name]'s perspective"** so scrims and VODs are never entered backwards.
  - Fast match entry/edit form: Date, Opponent Label, Result (`Win` / `Loss`), Side (`Blue` / `Red` / `Unknown`), Scouted Bans (multi-pick chips via `HeroAutocomplete`), Opponent Bans, 5 Player Picks (pre-populated from roster players, optional K/D/A + note).
  - Match list showing result badge, side, opponent, date, bans, picks, edit, and delete (with inline confirm).

- [ ] **Step 4: Build `AnalyticsTab.jsx` (lazy-loaded)**
  - Uses `recharts` (`ResponsiveContainer`, `BarChart`, `Bar`, `XAxis`, `YAxis`, `Tooltip`) to show Top Picked Heroes and Win Rate comparison (heroes with ≥ 1 game) plus team W/L summary cards.
  - Strictly imported via `React.lazy` inside `TeamPage.jsx`.

- [ ] **Step 5: Build `NotesBansTab.jsx` and `ShareTab.jsx`**
  - `NotesBansTab`: autosaved/explicit-save team scouting notes + derived "Must-Respect Heroes" (signature comfort or high pick/WR) and "Most Banned vs Them / By Them" lists from `computeTeamSummary`.
  - `ShareTab`: honest Google Docs-style status panel showing `Private (Local on this device)` active in Phase 1, instant `Export Team JSON` button (works offline right now), and clearly labeled Phase 2 preview controls (`Viewer` / `Editor` share link & email invites unlocked when Supabase is connected).

- [ ] **Step 6: Verify build, bundle split & lint**
  - Run: `npm test; npm run lint; npm run build`
  - Expected: exit 0; `dist/assets/` contains a separate lazy chunk for `AnalyticsTab` / `recharts` (not in main entry chunk).

- [ ] **Step 7: Commit**
  - `git add src/features/team && git commit -m "feat: add pre-match team scouting view and lazy analytics"`

---

### Task 6: Live Draft Mode & Settings Page

**Files:**
- Create: `src/features/draft/LiveDraftPage.jsx`, `src/features/settings/SettingsPage.jsx`
- Modify: `src/App.jsx` (verify routes point to real pages)

**Interfaces:**
- Consumes: `repo`, `db`, `computePlayerHeroPool`, `sortHeroPool`, `HeroBadge`, `isScreenshotImportConfigured`.
- Produces:
  - `LiveDraftPage({ teamId, onBack })`: zero-network, ultra-fast draft board.
  - `SettingsPage({ onBack })`: backup/restore, storage stats, roster info, optional Phase 4 screenshot import placeholder.

- [ ] **Step 1: Build `LiveDraftPage.jsx`**
  - Sticky ultra-compact top bar: Back button, Team Name, global hero search input (reuses `matchesHeroQuery` with shorthand aliases like `"yz"`, `"bene"`, `"haya"` across all 5 players instantly), sort toggle (`Pick %` | `WR %` | `Games`), banned/ours/enemy count pill, one-tap `Reset Draft` button.
  - Subtle inline micro-note under the header: `"Toggles are team-wide — flex picks highlight across every player."`
  - Renders all active enemy players (excluding empty `Sub` if no heroes, showing active 5 lanes first in a clean responsive grid: stacked compact cards on phone, 2–5 column layout on laptop/tablet).
  - Shows **every hero** in each player's pool with `HeroBadge`, hero name (via `getHeroDisplay`), `tabular-nums` **Pick %**, **WR %**, sample `(W/G)`, comfort dot, and ≥ 40px tap targets for:
    - `BAN` (dims row + strikethrough + rose tag)
    - `OURS` (denied by our pick — dims row + cyan tag)
    - `ENEMY` (picked by enemy — highlights row + amber border/tag)
  - Persists all three states strictly locally via `repo.toggleDraftBan` / `repo.toggleDraftOurPick` / `repo.toggleDraftEnemyPick` / `repo.resetDraftState`.
  - Zero `recharts` imports, zero network calls, zero blocking modals.

- [ ] **Step 2: Build `SettingsPage.jsx`**
  - Local data summary (`getStorageStats()`): teams, players, hero entries, matches, queued sync items.
  - Full JSON Export (`repo.exportBackupData()`) + JSON Import (`repo.importBackupData()`) displaying `{ inserted, updated, skippedOlder }` feedback plus an optional `"Force overwrite older timestamps"` button when `skippedOlder > 0`.
  - Bundled Hero Roster info (`HEROES.length` heroes + `HERO_ROSTER_META.patch` + `HERO_ROSTER_META.updatedAt`, offline-ready badge).
  - App Update pill (`Update available · Reload`) when PWA `needRefresh` is true.
  - Optional AI Screenshot Import section showing `Disabled (Phase 4 optional add-on)` driven by `isScreenshotImportConfigured()`.
  - Cloud Sharing (Phase 2) section explaining offline-first local mode is active until Supabase credentials are configured.

- [ ] **Step 3: Verify tests, lint & production build**
  - Run: `npm test; npm run lint; npm run build`
  - Expected: exit 0.

- [ ] **Step 4: Commit**
  - `git add src/features/draft src/features/settings src/App.jsx && git commit -m "feat: add live draft mode and settings backup page"`

---

### Task 7: End-to-End Verification (Unit Tests, Build, Offline PWA & Visual Check)

**Files:**
- Modify: any small issues found during verification only.

**Interfaces:**
- Consumes: complete Phase 1 app.
- Produces: verified production build, offline PWA reload proof, visual/functional check report.

- [ ] **Step 1: Run full automated checks**
  - Run: `npm test; npm run lint; npm run build`
  - Expected: all unit tests pass, 0 lint errors, clean `vite build` output with `sw.js`, `manifest.webmanifest`, and lazy-loaded `AnalyticsTab` chunk.

- [ ] **Step 2: Verify app in real browser (online + true offline reload)**
  - Start `npx vite preview --port 4173 --strictPort`, open in browser subagent:
    1. Create a sample enemy team, add 2–3 players with quick manual hero stats (using shorthand alias search like `"yz"` or `"haya"`) AND 1 logged match (confirming pick % and WR % calculate accurately and match perspective is clear).
    2. Open **Live Draft**, verify alias search filter, sort toggle, `BAN` / `OURS` / `ENEMY` mutually exclusive toggles (including a flex hero updating across 2 players), and `Reset Draft`.
    3. Verify **Analytics tab** renders lazy `recharts` chart, verify **Settings** shows storage counts and roster patch metadata.
    4. **True offline check:** Confirm service worker is active, switch browser/network to **Offline**, hard-reload, and open **Teams → Team Scouting → Analytics tab (lazy `recharts` chunk) → Live Draft → Settings** with zero `ChunkLoadError` and zero console errors.
    5. Check responsive layout (desktop + mobile viewport).

- [ ] **Step 3: Check git status & commit any verification fixes**
  - Stop preview server, run `git status`, commit only clean fixes if needed.
