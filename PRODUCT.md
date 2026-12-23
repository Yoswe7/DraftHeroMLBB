# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Mobile Legends: Bang Bang (MLBB) tournament players, coaches, and analysts preparing for bracket matches and calling bans/picks live during the 30-second draft timer on weak venue Wi-Fi or offline mobile devices.

## Product Purpose

DraftHero turns pre-match enemy scouting (team rosters, lane hero pools, match logs, comfort tiers, and notes) into instant, zero-lag draft-room intelligence—showing pick rates, win rates, open lanes, and likely next enemy picks as the tournament draft unfolds.

## Positioning

Local-first tournament scouting and broadcast-style live draft assistant that runs 100% offline on IndexedDB with bundled hero portraits, while offering optional Google Docs-style live team sharing (`Private`, `Viewer`, `Editor`) when online.

## Operating Context

- **Pre-match prep:** Desktop/laptop or mobile browser entry of enemy teams, 5 lane slots (+ Sub), quick manual hero stats (`+1W / +1L`), and scouted-team-perspective match logs (scrims and VODs).
- **Live tournament draft:** High-pressure 10-ban / 10-pick MPL/M-Series draft timer (`BO1–BO7`, `G1–G7`, Event Map: `Healing Turtle`, `Revealing Wisp`, `Flying Clouds`, `Golden Turret`) where every tap must respond in milliseconds with zero network dependency.
- **Venue constraints:** Unstable/weak mobile signal; PWA offline caching (`registerType: 'prompt'`) and Capacitor Android wrapper readiness (`android/`).

## Capabilities and Constraints

- **Offline-first storage:** Dexie (IndexedDB) local source of truth; zero login required for solo scouting.
- **Bundled hero roster:** 134 MLBB heroes (`src/data/heroes.json`) with shorthand draft aliases (`yz`, `bene`, `haya`, `lance`, etc.) and local portrait icons (`public/heroes/`).
- **Hybrid stat engine:** Combines manual baseline stats and match-log appearances without double-counting, displaying sample size `(W/G)` alongside every percentage.
- **Optional cloud sharing:** Supabase Auth + Postgres RLS (`private`, `cloud_private`, `link_viewer` via anonymous session, `link_editor` requiring sign-in, email invites) with coalesced outbox delta sync and automatic `(Local Backup)` fork on revocation.
- **Disabled Phase 4 boundary:** AI screenshot-to-stats adapter stubbed and disabled by default so core usage needs no API key.

## Brand Commitments

- **Name:** `DraftHero` (user-facing app title, PWA manifest, header brand, Android `appName`). Internal storage/backup keys (`mlbb_scout_db`, `mlbb-scout`) remain stable for data compatibility.
- **Iconography:** Geometric cyan shield-and-diamond emblem (`src/App.jsx`) paired with high-contrast dark esports-utility surfaces.
- **Honesty:** Always display underlying `(W/G)` sample counts; label Phase 1/2/4 boundaries and offline/disconnected states plainly without fabricated metrics.

## Evidence on Hand

- Production React 19 + Vite 8 + Tailwind v4 codebase in `d:\mlbb-scout`.
- 49 passing unit tests (`vitest`), 134-hero offline dataset (`src/data/heroes.json`), Supabase SQL migration (`supabase/migrations/20261222000000_phase2_sharing_sync.sql`), and Capacitor Android project (`android/`).

## Product Principles

1. **Instant on every tap:** Never wait on a network request to open a team, filter heroes, or lock a draft ban/pick.
2. **Draft-clock clarity:** Surface pick rate, win rate, open lanes, and next-pick insights at a glance without modal interruptions.
3. **Private by default, shareable like a doc:** Keep scouting on-device until the owner explicitly shares a team as `Viewer` or `Editor`.
4. **Never lose tournament data:** Guard backups with timestamp checks, preserve unsynced edits on revocation, and protect IndexedDB persistence.
