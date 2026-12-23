---
name: DraftHero
description: Offline-first MLBB tournament scouting and broadcast-style live draft design system.
colors:
  canvas-carbon: "#09090b"
  surface-graphite: "#111216"
  surface-steel: "#191b22"
  border-gunmetal: "#272a35"
  championship-gold: "#e5a93c"
  victory-emerald: "#10b981"
  ban-crimson: "#ef4444"
  cobalt-blue: "#3b82f6"
  muted-pewter: "#9ca3af"
  ink-primary: "#f1f5f9"
typography:
  display:
    fontFamily: "Chakra Petch, system-ui, -apple-system, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.025em"
  condensed:
    fontFamily: "Barlow Condensed, system-ui, -apple-system, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "0.02em"
  headline:
    fontFamily: "Chakra Petch, system-ui, -apple-system, sans-serif"
    fontSize: "1rem"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "-0.015em"
  body:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.45
    letterSpacing: "0em"
  label:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "0.025em"
rounded:
  sm: "6px"
  md: "8px"
  lg: "12px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.championship-gold}"
    textColor: "{colors.canvas-carbon}"
    rounded: "{rounded.md}"
    padding: "10px 16px"
    height: "40px"
  button-secondary:
    backgroundColor: "{colors.surface-graphite}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
    height: "40px"
  button-draft-lock:
    backgroundColor: "{colors.championship-gold}"
    textColor: "{colors.canvas-carbon}"
    rounded: "{rounded.lg}"
    padding: "10px 24px"
    height: "44px"
  card-surface:
    backgroundColor: "{colors.surface-graphite}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.lg}"
    padding: "16px"
  input-field:
    backgroundColor: "{colors.canvas-carbon}"
    textColor: "{colors.ink-primary}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
    height: "40px"
---

# Design System: DraftHero

## Overview

**Creative North Star: "The Broadcast Command Desk"**

DraftHero is an operational esports-utility interface designed for dark tournament venues, backstage prep rooms, and mobile screens under a 30-second draft timer. Rather than decorative gradients or heavy shadows, the system relies on crisp 1px structural borders, tonal navy layering, and unmistakable semantic color coding so a coach can read enemy hero pools, open lanes, and ban/pick states in a single glance.

**Key Characteristics:**
- Dark-only (`color-scheme: dark`) low-glare arena slate canvas (`#0b1120`) with high-contrast text (`#f1f5f9`).
- Tabular numerals (`font-variant-numeric: tabular-nums`) enforced globally on all win rates, pick rates, and `(W/G)` counts.
- Touch-first mobile ergonomics (`touch-action: manipulation`, ≥40px interactive targets, safe-area padding `pt-safe`/`pb-safe`).
- Broadcast 3-column tournament draft arena (`Blue Picks` | `Hero Grid` | `Red Picks + Scout Suggestion`).

## Colors

The palette pairs a deep slate-navy foundation with four high-signal tactical accents—every accent carries a strict semantic meaning so color alone communicates draft state.

### Primary
- **Championship Gold** (`#e5a93c`): Active focus rings, primary CTAs (`+ New Team`, `Live Draft`, `Export`), active navigation tabs, `#1` featured Scout Suggestion callout, and Event Map framing.

### Secondary
- **Cobalt Blue** (`#3b82f6`): Blue Side bans, Blue Pick wing atmosphere, and Ally picks.

### Tertiary
- **Victory Emerald** (`#10b981`): High win rates (`≥55% WR`), active local/synced badges, and `Link · Edit` status pills.
- **Ban Crimson** (`#ef4444`): Banned hero circles, strikethrough ban rows, low win rates (`<45% WR`), Red Side wing framing, and destructive/disconnected alerts.

### Neutral
- **Canvas Carbon** (`#09090b`): Root page background, input wells, and high-contrast text on gold fills.
- **Surface Graphite** (`#111216`): Primary cards, headers, side wings, and tab containers.
- **Surface Steel** (`#191b22`): Interactive hero rows, hover states, and nested suggestion rows.
- **Border Gunmetal** (`#272a35`): 1px structural hairline dividers and card borders.
- **Muted Pewter** (`#9ca3af`): Secondary metadata, sample denominators, and inactive tab labels.
- **Ink Primary** (`#f1f5f9`): Body copy, hero names, and primary headings.

### Named Rules
**The Semantic Signal Rule.** Championship Gold owns brand/priority focus, Cobalt Blue owns Blue Side/Ally, Victory Emerald owns ≥55% WR or active sync, and Ban Crimson owns Red Side/Ban or <45% WR—never mix these meanings decoratively.

## Typography

**Display Font:** `Chakra Petch` (self-hosted in `public/fonts/`, with `system-ui` fallback)
**Condensed Numerals/Callouts:** `Barlow Condensed` (self-hosted in `public/fonts/`, for `P1–P10` slot indices, team monograms, and featured pick percentages)
**Body Font:** `system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`
**Tabular Data:** System sans with `font-variant-numeric: tabular-nums` on all percentages, KDA, and draft slot indices.

**Character:** Zero-overhead native system stack that loads instantaneously offline and on Android WebViews, relying on weight (`600`–`800`), tight tracking (`-0.025em` on headings), and tabular numeral alignment for scannability.

### Hierarchy
- **Display** (`700`, `20px` / `1.25rem`, `line-height: 1.2`, `letter-spacing: -0.025em`): Page titles (`Enemy Teams`, team headers).
- **Headline** (`700`, `16px` / `1rem`, `line-height: 1.3`): Section titles, player IGN headers, and modal headers.
- **Body** (`400`, `14px` / `0.875rem`, `line-height: 1.45`): Notes, match logs, hero names, and form inputs.
- **Label** (`600`, `12px` / `0.75rem`, `letter-spacing: 0.025em`): Lane tags, `Pick %` / `WR %` micro-metrics, and uppercase slot badges (`P1–P10`, `B1–B5`).

### Named Rules
**The Tabular Alignment Rule.** Every percentage, match count `(W/G)`, and draft slot index (`P1–P10`) uses `tabular-nums` so columns never jitter when live `+1W / +1L` or draft states update.

## Layout

DraftHero uses two responsive spatial modes matched to the user's moment:
- **Prep & Browse (`max-w-6xl`, centered):** Single-column mobile, 2–3 column card grids on tablet/desktop (`16px`–`24px` container padding, `12px`–`16px` card gaps).
- **Live Draft Broadcast (`max-w-[1680px]`, headerless global nav):** Full-bleed top ban bar (`Blue Bans 1–5` | `Series · Game · Event Map` | `Red Bans 5–1`) over a 3-column arena (`250px` Blue wing | `minmax(0, 1fr)` Hero Grid | `340px` Red wing + Scout Suggestion card) on `lg+`, collapsing cleanly into vertical stacked sections on mobile (`390px+`) with zero horizontal overflow.

## Elevation & Depth

Surfaces are **flat and tonal-layered**, using 1px `#24324d` borders and subtle step-ups in background lightness (`#0b1120` → `#111a2e` → `#17233b`) rather than drop shadows. Only floating autocomplete popovers (`HeroAutocomplete`) carry a soft dark shadow (`0 10px 15px -3px rgba(0, 0, 0, 0.45)`).

### Named Rules
**The Border-Over-Shadow Rule.** Panels declare depth once with a 1px `#24324d` border and surface step; active draft turns add a crisp `2px` accent ring (`ring-2`) instead of glowing drop-shadows.

## Shapes

- **Cards & Containers:** `12px` radius (`rounded-xl`) with `1px` structural borders.
- **Buttons & Inputs:** `8px` radius (`rounded-lg`) for standard actions, `6px` (`rounded-md`) for compact inline toggles (`BAN` / `OURS` / `ENEMY`), and `12px` for primary draft lock buttons.
- **Hero Portraits & Draft Bans:** Circular (`9999px` / `rounded-full`) in the Live Draft Hero Picker Grid and top Ban Circles (`40px`–`48px`), and `6px`–`8px` rounded squares in compact roster/match lists.

## Components

### Buttons
- **Shape:** Gently rounded (`8px`), minimum `40px` height (`44px` for primary Live Draft lock CTA) with `touch-action: manipulation`.
- **Primary:** Tactical Cyan (`#22d3ee`) fill with Canvas Abyss (`#0b1120`) bold text; `hover:brightness-110`.
- **Secondary:** Surface Navy (`#111a2e`) fill with `1px` Border Slate (`#24324d`), Ink Primary (`#f1f5f9`) text; `hover:border-accent/60`.
- **Focus:** `2px` Tactical Cyan focus-visible ring (`ring-2 ring-accent/60`).

### Chips & Status Pills
- **Style:** `9999px` pill for connection/turn status (`Local only`, `Offline`, `Synced`, `<<< Ally Team Ban`) and `6px` badges for lane/comfort tags (`EXP`, `JGL`, `Signature`).
- **State:** Banned/denied hero rows dim (`opacity-60`, `line-through` text) while picked enemy heroes highlight with a Priority Gold (`#fbbf24`) border and `15%` amber tint.

### Cards / Containers
- **Corner Style:** `12px` (`rounded-xl`).
- **Background:** `#111a2e` on `#0b1120` canvas; side draft wings use subtle vertical side-hue gradients (`cyan-950/45` for Blue, `rose-950/45` for Red) fading into `#0b1120`.
- **Border:** `1px solid #24324d`.
- **Internal Padding:** `12px`–`20px`.

### Inputs / Fields
- **Style:** `#0b1120` background, `1px solid #24324d` stroke, `8px` radius, `40px`–`42px` min height.
- **Focus:** Border shifts to `#22d3ee` with subtle cyan ring.

### Signature Component: Scout Suggestion Card
Docked beneath the Red Pick wing on desktop (and stacked on mobile), featuring `Pool` / `Flex` / `Synergy` tabs, open-lane badges, a `#1` Priority Gold featured hero callout with one-tap `Ban`/`Lock`, and `#2`–`#5` horizontal progress-bar rows.

## Do's and Don'ts

### Do:
- **Do** show `(W/G)` sample sizes alongside every win rate and pick rate.
- **Do** keep all Live Draft interactive controls ≥40px tall for fast mobile thumb taps.
- **Do** fall back to role-colored hero initials (`HeroBadge`) whenever a portrait PNG is absent.
- **Do** persist `env(safe-area-inset-top)` / `env(safe-area-inset-bottom)` padding for mobile notches and Capacitor Android.

### Don't:
- **Don't** import `recharts` or trigger network calls inside `LiveDraftPage`.
- **Don't** use `window.confirm` or `window.alert`—use inline confirmations.
- **Don't** use hotlinked remote hero portraits that break or stall offline.
- **Don't** auto-reload the service worker (`registerType: 'autoUpdate'`) mid-draft; keep `registerType: 'prompt'`.
