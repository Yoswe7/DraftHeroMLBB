# Brand Guidelines: DraftHero

## Brand Identity

- **Name:** **DraftHero** (always PascalCase, one word—never `Draft Hero` or `draft-hero` in UI copy).
- **Tagline:** *Scout the pool. Win the draft.*
- **Category:** Competitive esports utility — MLBB tournament scouting & live draft intelligence.
- **Personality:** Sharp, composed, tactical, zero-fluff. Built for coaches and shotcallers under a 30-second draft clock, not casual social feeds.

## Brand Mark & Symbolism

- **Primary Emblem:** Geometric Shield + Inner Diamond (`24×24` viewBox in [App.jsx](file:///d:/mlbb-scout/src/App.jsx) and PNG app icons `public/pwa-192x192.png` / `public/pwa-512x512.png`).
  - Outer shield stroke in Championship Gold (`#e5a93c`) with subtle `15%` gold fill (`#e5a93c26`) on Deep Carbon (`#09090b`).
  - Inner solid gold diamond representing tactical precision and locked-in picks.
- **Clear Space & Usage:** Pair the emblem with `DraftHero` set in bold (`700`) tight-tracked sans-serif (`-0.025em`). Keep the emblem flat—no drop-glows or gradients.

## Voice & Copy Rules

- **Direct and action-named:** Buttons name the exact action (`Live Draft`, `Lock In`, `Ban`, `Swap Side`, `Export Team JSON`), never vague labels (`Submit`, `Go`, `Manage`).
- **Tactical honesty:** Always show sample sizes alongside percentages (`80% WR (4/5)`), and clearly state perspective (`"Match result & bans are from [Team Name]'s perspective"`).
- **Calm status language:** Network and sync states are quiet and factual (`Local only`, `Offline`, `Syncing…`, `Disconnected`), never alarming red banners for normal offline mode.

## Naming & Domain Vocabulary

| Concept | Canonical UI Term | Never Use |
|---|---|---|
| Live drafting screen | **Live Draft** | Draft Simulator / Playground |
| Our team in draft | **ALLY** / **OURS** | Home / Team A |
| Scouted opponent | **ENEMY** | Away / Team B |
| MLBB map mechanic | **Event Map** (`Healing Turtle`, `Revealing Wisp`, `Flying Clouds`, `Golden Turret`) | Stage / Arena |
| Comfort levels | `Signature`, `Comfort`, `Pocket` | S-Tier, Main, Cheese |
| Sharing roles | `Private`, `Viewer`, `Editor`, `Owner` | Admin, Guest |

## Color Signature

DraftHero is recognized by **Deep Carbon (`#09090b`)** and **Matte Graphite (`#111216`)** anchored by **Championship Gold (`#e5a93c`)** for primary brand focus, enemy priority & signature picks, **Victory Emerald (`#10b981`)** for high win rates, **Cobalt Blue (`#3b82f6`)** for Blue Side / Ally picks, and **Ban Crimson (`#ef4444`)** for Red Side / bans & losses.
