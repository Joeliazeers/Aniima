---
name: aniima
description: "A covers-first tracker for anime and manga. A near-black, faintly blue canvas and quiet neutral chrome let cover art carry all the color; one scarce lavender marks focus, links and the primary action. Calm, focused, slightly playful: dense where you manage a list, generous where you browse covers. Dark and light themes are twins of the same roles; cover overlays and a few fills stay fixed."

colors:
  primary: "#7556ee"
  on-primary: "#ffffff"
  primary-hover: "#6a4be6"
  primary-pressed: "#5d3fd8"
  link: "#a08cff"
  focus-ring: "#a08cff"
  border-control: "#62666d"
  ink: "#f7f8f8"
  ink-muted: "#d0d6e0"
  ink-subtle: "#8a8f98"
  ink-tertiary: "#62666d"
  canvas: "#010102"
  surface-1: "#0f1011"
  surface-2: "#141516"
  surface-3: "#18191a"
  surface-4: "#191a1b"
  hairline: "#23252a"
  hairline-strong: "#34343a"
  hairline-tertiary: "#3e3e44"
  inverse-canvas: "#ffffff"
  inverse-surface-1: "#f5f6f6"
  inverse-surface-2: "#f6f7f7"
  inverse-ink: "#000000"
  semantic-success: "#27a644"
  status-watching: "#3fb950"
  status-completed: "#58a6ff"
  status-plan: "#9da3ad"
  status-paused: "#d4a72c"
  status-dropped: "#ec6a88"
  danger: "#ff7b72"
  warning: "#f0883e"
  info: "#39c5cf"
  danger-fill: "#b42318"
  semantic-overlay: "#00000099"
  scrim: "#010102b8"
  on-scrim: "#f7f8f8"
  # Light theme: one `-light` twin per role (Colors → Light Theme). on-primary,
  # semantic-overlay, scrim, on-scrim and danger-fill are theme-invariant.
  primary-light: "#6140dc"
  primary-hover-light: "#5836d0"
  primary-pressed-light: "#4d2ec0"
  link-light: "#6140dc"
  focus-ring-light: "#6140dc"
  border-control-light: "#7a7f87"
  ink-light: "#0f1011"
  ink-muted-light: "#3c4149"
  ink-subtle-light: "#5f646c"
  ink-tertiary-light: "#7a7f87"
  canvas-light: "#fcfcfd"
  surface-1-light: "#f5f6f7"
  surface-2-light: "#eff0f2"
  surface-3-light: "#e8e9ec"
  surface-4-light: "#e2e3e7"
  hairline-light: "#cfd1d7"
  hairline-strong-light: "#b4b7bf"
  hairline-tertiary-light: "#a9adb5"
  inverse-canvas-light: "#0f1011"
  inverse-surface-1-light: "#18191a"
  inverse-surface-2-light: "#1e1f21"
  inverse-ink-light: "#ffffff"
  semantic-success-light: "#13702c"
  status-watching-light: "#116329"
  status-completed-light: "#0550ae"
  status-plan-light: "#57606a"
  status-paused-light: "#7d4e00"
  status-dropped-light: "#a8325e"
  danger-light: "#b42318"
  warning-light: "#9a3412"
  info-light: "#0b6b75"

typography:
  display:
    fontFamily: "Inter, Noto Sans JP, system-ui, sans-serif"
    fontSize: 40px
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: -1px
  title:
    fontFamily: "Inter, Noto Sans JP, system-ui, sans-serif"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: -0.4px
  heading:
    fontFamily: "Inter, Noto Sans JP, system-ui, sans-serif"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: -0.2px
  body:
    fontFamily: "Inter, Noto Sans JP, system-ui, sans-serif"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: 0
  body-sm:
    fontFamily: "Inter, Noto Sans JP, system-ui, sans-serif"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.45
    letterSpacing: 0
  label:
    fontFamily: "Inter, Noto Sans JP, system-ui, sans-serif"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: 0
  caption:
    fontFamily: "Inter, Noto Sans JP, system-ui, sans-serif"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: 0
  numeric:
    fontFamily: "Inter, Noto Sans JP, system-ui, sans-serif"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: 0

rounded:
  xs: 4px
  sm: 6px
  cover: 6px
  md: 8px
  lg: 12px
  xl: 16px
  xxl: 24px
  pill: 9999px
  full: 9999px

spacing:
  xxs: 4px
  xs: 8px
  sm: 12px
  md: 16px
  lg: 24px
  xl: 32px
  xxl: 48px
  section: 96px

components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: 0 14px
    height: 44px
  button-primary-pressed:
    backgroundColor: "{colors.primary-pressed}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    height: 44px
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    height: 44px
  button-secondary:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: 0 14px
    height: 44px
  button-tertiary:
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: 0 14px
    height: 44px
  button-inverse:
    backgroundColor: "{colors.inverse-canvas}"
    textColor: "{colors.inverse-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: 0 14px
    height: 44px
  text-input:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: 0 12px
    height: 44px
  text-input-focused:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: 0 12px
    height: 44px
  cta-banner:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.ink}"
    typography: "{typography.title}"
    rounded: "{rounded.lg}"
    padding: 48px
  status-badge:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.ink}"
    typography: "{typography.caption}"
    rounded: "{rounded.pill}"
    padding: 2px 8px
  button-danger:
    backgroundColor: "{colors.danger-fill}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: 0 14px
    height: 44px
  text-input-error:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: 0 12px
    height: 44px
  toast:
    backgroundColor: "{colors.surface-3}"
    textColor: "{colors.ink}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.md}"
    padding: 12px 16px
  media-card:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.cover}"
    padding: 0
  list-row:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.body-sm}"
    padding: 0 12px
    height: 52px
  progress-stepper:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.ink}"
    typography: "{typography.numeric}"
    rounded: "{rounded.md}"
    height: 44px
  status-select:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: 0 12px
    height: 44px
  sheet:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.xl}"
    padding: 24px
  rec-hero:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: 24px
  genre-tag:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.ink-muted}"
    typography: "{typography.caption}"
    rounded: "{rounded.sm}"
    padding: 0 6px
    height: 20px
  cooldown-button:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: 0 14px
    height: 44px
  cooldown-button-waiting:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: 0 14px
    height: 44px
  empty-state:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink-muted}"
    typography: "{typography.body}"
    padding: 48px 24px
  skeleton:
    backgroundColor: "{colors.surface-2}"
    rounded: "{rounded.cover}"
  top-nav:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    height: 56px
  bottom-tab-bar:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.ink-subtle}"
    typography: "{typography.caption}"
    height: 64px
---

# Design System: aniima

## Overview

**Creative North Star: "The Quiet Shelf"**

A shelf of anime and manga where the only color comes from the spines. Cover art is the hero on every screen (PRODUCT.md, binding); the interface is the shelf: near-black, faintly blue, and deliberately uneventful, so a wall of covers reads as the collection, not as decoration around it. The same restraint runs through the light theme, which is a twin of the dark one, role for role, except for the few fixed tokens that never change (Twin Token Rule).

Two densities live in one system. Browsing is generous: cover grids, room around each title, the art doing the talking. Managing is dense: the desktop list is a compact table, and the phone logs "+1 episode" in one tap from a bottom tab bar. Calm and focused by default; the slight playfulness belongs to small moments (the +1 tap, a series hitting Completed), never to the chrome.

The interface earns trust by being honest: every status has a label or icon, every automatic action can be undone, and nothing invents social proof.

**Key Characteristics:**
- **Covers lead, chrome recedes.** Cover art is the only imagery and the only saturated color on most screens.
- **One scarce accent.** Lavender ({colors.primary}) marks focus, links and the single primary action, and nothing else.
- **Depth without shadow.** A surface ladder (canvas → surface-1 … surface-4) plus hairline borders carries hierarchy.
- **Twin themes.** Every color role has a `-light` twin, except five fixed ones; components never name a theme.
- **No gradients, no spotlight cards, no invented social proof.**

## Colors

Neutral chrome with one lavender accent; everything else is the covers.

### Accent
- **Lavender** ({colors.primary}): Brand mark and the primary action's fill.
- **Lavender Hover** ({colors.primary-hover}) and **Lavender Pressed** ({colors.primary-pressed}): one and two steps darker, so white labels stay above AA and pressed is visibly different from rest and hover.
- **Link** ({colors.link}): Link and inline-action text. Lighter than the fill in dark, because the fill fails AA as text on dark surfaces. Links in running text and the data-sources line are also underlined (1px, offset 2px), so color is never the only cue; navigation, buttons and cards are identified by position and stay plain.
- **Focus Ring** ({colors.focus-ring}): The keyboard focus outline on every interactive element.

### Surface
- **Canvas** ({colors.canvas}): Page background: near-black with a faint blue tint, the backdrop covers sit on.
- **Surface 1** ({colors.surface-1}): One step up: cards, panels, the bottom tab bar.
- **Surface 2** ({colors.surface-2}): Two steps up: hovered and selected cards and rows.
- **Surface 3** ({colors.surface-3}): Three steps up: menus, popovers.
- **Surface 4** ({colors.surface-4}): Four steps up: the highest lift.
- **Hairline** ({colors.hairline}): 1px borders on cards and dividers.
- **Hairline Strong** ({colors.hairline-strong}): Stronger 1px borders on lifted surfaces.
- **Hairline Tertiary** ({colors.hairline-tertiary}): Borders for nested surfaces.
- **Border Control** ({colors.border-control}): The 1px boundary of inputs, secondary buttons, checkboxes and selects. Hairlines are decoration; this one holds 3:1 against every surface, so a control can be found without color or hover.
- **Inverse Canvas** ({colors.inverse-canvas}): The landing hero's single inverse CTA.
- **Inverse Surface 1 / 2** ({colors.inverse-surface-1}, {colors.inverse-surface-2}): Lifts on the inverse canvas.

### Text
- **Ink** ({colors.ink}): Titles and body.
- **Ink Muted** ({colors.ink-muted}): Secondary text and metadata (format, year, episode counts).
- **Ink Subtle** ({colors.ink-subtle}): Tertiary text: inactive tabs, data sources, captions.
- **Ink Tertiary** ({colors.ink-tertiary}): Disabled states and large text only (3:1); never footnotes or body copy.

### Status and Semantic

Information, not decoration. Each hue holds 4.5:1 on every surface of its theme, so it works as an icon or a short label, and each has a fixed icon so color is never the only cue.

| Role | Icon | Meaning |
|---|---|---|
| {colors.status-watching} | play | Watching / Reading (the label is kind-aware) |
| {colors.status-completed} | check | Completed |
| {colors.status-plan} | bookmark | Plan to watch / read |
| {colors.status-paused} | pause | Paused (MAL "On-Hold") |
| {colors.status-dropped} | circle-x | Dropped |
| {colors.semantic-success} | circle-check | An action worked |
| {colors.danger} | octagon-alert | Errors and destructive actions |
| {colors.warning} | triangle-alert | Needs attention: sync conflicts, a title missing from the catalog |
| {colors.info} | info | Neutral notices: import progress, "MAL is newer" |

The hues follow MAL's familiar mapping (watching green, completed blue, paused amber, dropped red, plan grey) so imported lists read the same. Dropped is a rose, not the danger red, so a dropped title never looks like an error.

**The Semantic Is Not Accent Rule.** Status and semantic hues appear only at badge or icon size: a status icon, a badge label, a 3px status stripe, an inline error message. Never as a fill, a section background, a heading or running text, and always next to their label or icon. The one fill is **Danger Fill** ({colors.danger-fill}), and only on the confirm button of a destructive action (`button-danger`).

- **Overlay** ({colors.semantic-overlay}): Backdrop behind sheets and dialogs (60% black, theme-invariant).
- **Scrim** ({colors.scrim}) and **On Scrim** ({colors.on-scrim}): the dark band under anything drawn on cover art, and the text and icons on it (Shapes → Cover Art).

### Light Theme

The light theme mirrors the dark rules: a faint cool tint instead of pure white, a ladder that steps away from the canvas (darker in light, as it steps lighter in dark), hairlines doing the separating, and lavender kept scarce. Lavender deepens one step in light ({colors.primary-light}) so it holds AA as link text and under white CTA labels; success green deepens the same way ({colors.semantic-success-light}).

**The Twin Token Rule.** Every color role, except the five theme-invariant ones below, has a `-light` twin in the frontmatter (`canvas` → `canvas-light`, `ink-subtle` → `ink-subtle-light`, and so on). `on-primary`, `semantic-overlay`, `scrim`, `on-scrim` and `danger-fill` are theme-invariant. Components name the role, never a theme: the component tokens reference the base key, and the light theme swaps every role for its twin. **Cover overlays ignore the theme:** the art looks the same in both themes, so anything drawn on it ignores the theme too. Text and icons use `scrim` and `on-scrim`, never `ink`; status stripes use the base (dark) status hues in both themes (in `globals.css`, pinned `--art-status-*` properties that `[data-theme]` never overrides); focus uses the on-art ring (Elevation & Depth).

**Toggle-ready mapping.** In `globals.css` each role becomes one custom property (`--color-canvas`, `--color-ink-subtle`, …). Three layers decide its value:

```css
@theme {
  /* Base roles only. A -light key here would mint utilities like bg-canvas-light. */
  --color-canvas: /* canvas */;
  --color-ink-subtle: /* ink-subtle */;
  /* … one line per role */
}
:root { color-scheme: dark; }

/* The user's choice, set by next-themes. */
[data-theme="light"] {
  color-scheme: light;
  --color-canvas: /* canvas-light */;
  /* … every -light twin */
}

/* First paint and no-JS: follow the OS until next-themes sets data-theme. */
@media (prefers-color-scheme: light) {
  :root:not([data-theme]) {
    color-scheme: light;
    --color-canvas: /* canvas-light */;
    /* … the same twins */
  }
}
```

next-themes runs with `attribute="data-theme"` and `defaultTheme="system"`. Tailwind v4's color utilities read the properties, so a toggle changes no class names. `color-scheme` keeps native controls, scrollbars and autofill in the active theme. A component that hard-codes a hex value, or names a `-light` key directly, breaks the toggle.

### Contrast

WCAG 2.2 AA, worst case across canvas through surface-4 in each theme. Text needs 4.5:1; focus rings and control boundaries need 3:1.

| Role | Dark | Light | Limit |
|---|---|---|---|
| ink | 16.4:1 | 14.8:1 | any text |
| ink-muted | 11.9:1 | 8.0:1 | any text |
| ink-subtle | 5.4:1 | 4.6:1 | any text |
| ink-tertiary | 3.0:1 | 3.1:1 | disabled and large text only |
| link | 6.1:1 | 4.7:1 | any text |
| white on primary | 4.7:1 | 6.1:1 | button labels |
| white on primary-hover | 5.4:1 | 7.5:1 | button labels |
| white on primary-pressed | 6.4:1 | 9.4:1 | button labels |
| focus-ring | 6.1:1 | 4.7:1 | 3:1 needed |
| border-control | 3.0:1 | 3.1:1 | 3:1 needed |
| semantic-success | 5.5:1 | 4.8:1 | any text |
| status-watching / completed / plan | 6.9 / 6.9 / 6.9:1 | 5.8 / 5.9 / 5.0:1 | icon and label size |
| status-paused / dropped | 7.8 / 5.8:1 | 5.5 / 5.0:1 | icon and label size |
| danger / warning / info | 6.9 / 6.9 / 8.4:1 | 5.1 / 5.7 / 4.9:1 | icon and label size |
| white on danger-fill | 6.6:1 | 6.6:1 | button-danger label |
| on-scrim on the scrim, over any cover | 8.6:1 | 8.6:1 | worst case: a pure-white cover |
| status stripe (base hues) on the scrim, over any cover | 3.0:1 | 3.0:1 | 3:1 needed; worst case: dropped over a white cover |
| on-art focus ring, best of its two rings | 3.8:1 | 3.8:1 | 3:1 needed; worst case over any cover color |

Hairlines are decoration, not control boundaries: they stay visible on every surface (at least 1.13:1 dark, 1.19:1 light) without claiming 3:1.

## Typography

**Face:** Inter, one face for everything (plan 06 allows one display and one UI face; one is enough). Loaded with `next/font/google` as a variable font: self-hosted at build, Latin subset, `display: "swap"`.

**Native-title fallback:** Noto Sans JP, KR, SC and TC through `next/font` with `preload: false`; their unicode-range subsets download only when a native title needs them. Every element holding a native title carries `lang` from the title's country of origin (JP → `ja`, KR → `ko`, CN → `zh-Hans`, TW → `zh-Hant`), so screen readers use the right voice and the browser picks the right face and line breaking. Full stack: Inter, Noto Sans JP, Noto Sans KR, Noto Sans SC, Noto Sans TC, system-ui, sans-serif.

**Character:** a quiet, legible sans that stays out of the covers' way. Weight does the work, not size: 600 for titles, 500 for controls, 400 for text.

### Hierarchy

| Token | Size | Weight | Line height | Tracking | Use |
|---|---|---|---|---|---|
| `{typography.display}` | 40px | 600 | 1.1 | -1px | Landing hero only |
| `{typography.title}` | 24px | 600 | 1.25 | -0.4px | Page titles: a title's detail page, My List, Profile; the landing CTA banner |
| `{typography.heading}` | 18px | 600 | 1.3 | -0.2px | Section and row headings ("Continue watching"), sheet titles, empty-state headings |
| `{typography.body}` | 16px | 400 | 1.5 | 0 | Reading text: synopsis, settings copy, form fields. Max 70ch per line |
| `{typography.body-sm}` | 14px | 400 | 1.45 | 0 | Card titles, table cells, toasts |
| `{typography.label}` | 14px | 500 | 1.2 | 0 | Buttons, navigation, tabs, menu items |
| `{typography.caption}` | 12px | 400 | 1.4 | 0 | Meta lines, badges, tab-bar labels, data sources, field messages |
| `{typography.numeric}` | 14px | 500 | 1.2 | 0 | Progress ("7 / 12"), scores, counts |

**The Tabular Rule.** Every number that sits in a column or changes in place (progress, scores, counts, table cells) uses `font-variant-numeric: tabular-nums`, so "+1" never shifts its neighbours and columns stay aligned. `{typography.numeric}` carries it by default.

**The One Display Rule.** `{typography.display}` appears only in the landing hero. App screens start at `{typography.title}`: the covers are the loudest thing on the page, not the type.

## Layout

### Spacing System

- **Base unit**: 4px.
- **Tokens (front matter)**: `{spacing.xxs}` 4px · `{spacing.xs}` 8px · `{spacing.sm}` 12px · `{spacing.md}` 16px · `{spacing.lg}` 24px · `{spacing.xl}` 32px · `{spacing.xxl}` 48px · `{spacing.section}` 96px.
- Card and panel padding: `{spacing.lg}` 24px; CTA banners `{spacing.xxl}` 48px.
- Buttons and inputs are 44px tall (`height` in their tokens); horizontal padding 14px on buttons, 12px on inputs.

### Grid & Container

- Max content width around 1280px, with `{spacing.md}` 16px side gutters on phones and `{spacing.lg}` 24px from tablet up.
- **Cover grids** auto-fill columns of at least 140px (2-up on a 375px phone, 6–8 up on desktop) with `{spacing.md}` 16px gaps. Rows of covers (Continue watching, This Season) snap-scroll horizontally on phones and become a grid on desktop.
- **Exception, recommendation sections** (a fixed 10 picks): below 1024px one snap-scroll row (cards 150px wide, the next one peeking); from 1024px exactly 5 columns, so a batch is two full rows. Auto-fill would leave 8 + 2.
- The desktop list is a full-width table; on phones it becomes a single column of rows.

### Touch Targets

**The 44 Rule.** Every interactive element has a hit area of at least 44 × 44px in both directions, on every viewport (PRODUCT.md). Small visuals (a badge, a stepper glyph, a 16px icon) keep their size and grow the hit area with padding, never by shrinking spacing between neighbours.

### Breakpoints

| Name | Width | Key changes |
|---|---|---|
| Phone | < 768px | Bottom tab bar; top bar keeps logo, search icon and avatar; list as stacked rows |
| Tablet | 768–1279px | Top bar with full navigation; bottom tab bar gone |
| Desktop | ≥ 1280px | Content width caps at ~1280px; denser cover grid |

### Navigation

- **Desktop and tablet (≥ 768px):** `top-nav` with logo · Browse · My List · Discover · global search (⌘K / Ctrl+K command palette) · theme toggle · avatar menu (Profile, Settings, Admin for admins, Log out).
- **Phone (< 768px):** `bottom-tab-bar` with five labelled items: Home · Browse · List · Discover · Profile. Never a hamburger: the five destinations stay one tap away in the thumb zone. The top bar keeps the logo, a search icon that opens full-screen search, and the avatar, in one row. The tab bar is for signed-in users: four of its five destinations need an account, so guests get no tab bar and a one-row top bar instead: logo · Browse · search · Log in.
- **Signed-in landing:** logging in or signing up goes to `/home`, and `/` sends a signed-in visitor there too; the landing is for guests (plan 04 §4.5).
- **Sticky bars never hide focus** (WCAG 2.4.11): `scroll-padding-top` equals the top bar's height (plus the sticky table header on /list), and on phones `scroll-padding-bottom` equals the tab bar plus the safe-area inset.

### Whitespace Philosophy

The dark canvas is the whitespace. Browse screens give covers room; list screens tighten to a table. Sections separate by lift onto surface-1 panels or by `{spacing.xxl}` 48px gaps, not by rules or color bands.

## Elevation & Depth

| Level | Treatment | Use |
|---|---|---|
| 0 (flat) | No shadow, no border | Body text, cover grids, data sources |
| 1 (charcoal lift) | `{colors.surface-1}` background on canvas, 1px `{colors.hairline}` | Default cards, panels, bottom tab bar |
| 2 (surface-2 lift) | `{colors.surface-2}` background, 1px `{colors.hairline-strong}` | Hovered and selected cards and rows |
| 3 (surface-3 lift) | `{colors.surface-3}` background, 1px `{colors.hairline-strong}` border | Menus, popovers, the sheet's open edge |
| 4 (focus ring) | 2px solid `{colors.focus-ring}` outline at full opacity, 2px offset | Every focused interactive element (`:focus-visible`) |
| 4a (focus on art) | Two-tone: a 2px `{colors.on-scrim}` ring with a 2px `{colors.scrim}` halo outside it | Controls drawn on cover art ("+1", More): one of the two always clears 3:1 against any cover |

Depth comes from the surface ladder and hairlines. No drop shadows on dark.

### Decorative Depth

- **Cover art is the only decorative depth.** No illustrations, textures or atmospheric gradients in the chrome.
- **No spotlight cards.**

## Shapes

### Border Radius Scale

| Token | Value | Use |
|---|---|---|
| `{rounded.xs}` | 4px | Small chips |
| `{rounded.sm}` | 6px | Inline tags |
| `{rounded.cover}` | 6px | Cover art, at every size |
| `{rounded.md}` | 8px | All buttons, form inputs |
| `{rounded.lg}` | 12px | Cards, panels, CTA banners |
| `{rounded.xl}` | 16px | Sheets and dialogs |
| `{rounded.xxl}` | 24px | Not used yet |
| `{rounded.pill}` | 9999px | Status badges |
| `{rounded.full}` | 9999px | Avatar circles |

### Cover Art

**The Cover Leads Rule.** Covers are the protagonist of every browse surface; chrome never competes with them for color or attention.

- **Aspect 2:3**, always: the box is fixed before the image loads (explicit width and height via `next/image`), so nothing shifts.
- **Placeholder:** the box is filled with the title's own `cover_color` from the catalog while the image loads; `{colors.surface-2}` when a title has none.
- **Fit:** `object-fit: cover`, centered. Cropping a few pixels to hold 2:3 is fine; stretching or letterboxing is not.
- **Corners:** `{rounded.cover}` at every size, from 40px thumbnails to the detail-page cover.
- **The Scrim Rule.** Text never sits directly on art. Any label or icon over a cover (status ribbon, score, quick-action buttons) sits on a `{colors.scrim}` band in `{colors.on-scrim}`, in both themes; on banners, the band covers the full text block.
- Avatar circles use `{rounded.full}` at 32–40px.

## Components

### Buttons

**`button-primary`**: the one primary action per view ("Add to list", "Import").
- Background `{colors.primary}`, text `{colors.on-primary}`, type `{typography.label}`, height 44px, padding 0 14px, rounded `{rounded.md}`.
- Hover lives in `button-primary-hover` ({colors.primary-hover}), pressed in `button-primary-pressed` ({colors.primary-pressed}): each one step darker, white labels above AA in both themes.
- Focus: the shared focus ring (Elevation & Depth, level 4).

**`button-secondary`**: secondary actions ("Import from MAL", "Cancel").
- Background `{colors.surface-1}`, text `{colors.ink}`, type `{typography.label}`, height 44px, padding 0 14px, rounded `{rounded.md}`. 1px `{colors.border-control}` border; hover lifts to `{colors.surface-2}`.

**`button-tertiary`**: plain text button for low-emphasis actions.
- No background (it sits on whatever surface holds it), text `{colors.ink}`, type `{typography.label}`, rounded `{rounded.md}`, height 44px, padding 0 14px; hover adds `{colors.surface-2}`.

**Pending and disabled** (every button): pending keeps the label, adds a spinner before it, sets `aria-busy` and ignores further presses (plan 06: disabled submit while pending). Disabled uses `aria-disabled`, `{colors.ink-tertiary}` label, and keeps its border so it still reads as a control.

**`button-inverse`**: landing hero only, the single inverse CTA over the cover collage.
- Background `{colors.inverse-canvas}`, text `{colors.inverse-ink}`, type `{typography.label}`, rounded `{rounded.md}`, height 44px, padding 0 14px.

### Containers

**`cta-banner`**: the landing page's closing call to action.
- Background `{colors.surface-1}`, text `{colors.ink}`, type `{typography.title}`, rounded `{rounded.lg}`, padding 48px.

### Inputs & Forms

**`text-input`** + **`text-input-focused`**: login, register, settings, search.
- Background `{colors.surface-1}`, text `{colors.ink}`, type `{typography.body}`, rounded `{rounded.md}`, height 44px, padding 0 12px, 1px `{colors.border-control}` border.
- Focused state keeps the surface and adds the shared focus ring. A visible `<label>` above every field; placeholder text is never the label.

### Status

**`status-badge`**: a list status, always icon plus label.
- Background `{colors.surface-2}`, label `{colors.ink}`, type `{typography.caption}`, rounded `{rounded.pill}`, padding 2px 8px.
- The status icon (Status and Semantic table) leads the label in that status's hue. The label is kind-aware: "Watching" for anime, "Reading" for manga.

### Media

**`media-card`**: one title, everywhere a title appears (plan 06 `MediaCard`). Variants share one anatomy and one set of quick actions.
- **grid** (browse, rows on Home): the 2:3 cover (Shapes → Cover Art) on bare `{colors.canvas}`, no panel around it; below it the title in `{typography.body-sm}` `{colors.ink}`, two lines then ellipsis; then one meta line in `{typography.caption}` `{colors.ink-muted}`: format · year · score (a star icon plus the number, tabular figures).
- **row** (the list on phones and tablets, search results): two lines beside a 64px-wide cover (96px tall). Line 1: the title (two lines, then ellipsis) and the meta line. Line 2: the `progress-stepper`, right-aligned in the thumb zone, and the More button. The status lives in More, since the list is already filtered by status chips; where it isn't (search results), the meta line carries the status icon and label. About 120px tall. The desktop list uses `list-row` instead.
- **compact** (command palette, relations): a 40px-wide cover, one-line title, meta. 56px tall.
- **In the user's list:** a status ribbon across the bottom of the cover: `{colors.scrim}` band, a 3px stripe in the status hue along its top edge (base hue in both themes), and in `{colors.on-scrim}` the status icon plus, for Watching and Reading, the progress "8 / 12" in `{typography.numeric}` (plan 04: Continue watching shows progress); other statuses show their label. The status word is always in the ribbon's accessible name ("Watching, episode 8 of 12").
- **Your score (grid view of /list):** the scrim badge shows the user's own rating (a star and the number) instead of the catalog score, and nothing when the entry is unrated.
- **Quick actions:** "+1" (when the status is Watching or Reading) and the status menu, the same on every card. On a grid card both sit on the cover: "+1" at the right end of the status ribbon, More (the status menu, edit, remove) as a 32px scrim circle in the top-right corner, each with a 44px hit area, so they fit side by side on a 163px phone card. On touch devices (`hover: none`) they are always visible, so "+1" is one tap from every card, Home's "Continue watching" included. With a mouse they appear on hover and on keyboard focus (`:focus-within`), never hover-only. Tapping the cover or title opens the detail page.
- **"+1" on a card** updates the ribbon's number in place, announces it like the stepper ("Episode 9 of 12"), enters the undo history and shows a short toast ("Frieren · Episode 9 · Undo"). A touch that starts a horizontal pan (a swipe through a snap-scroll row) never triggers it. Accessible names say what they act on: "Mark episode 9 of Frieren watched", "More actions for Frieren".
- **Motion:** hover lifts the card 2px over 150ms ease-out. Under `prefers-reduced-motion` the lift is dropped; the surface change stays.

**`list-row`**: one entry in the desktop list table, compact and scannable (PRODUCT.md: the dense table is the default desktop view).
- Background `{colors.canvas}`, text `{colors.ink}`, type `{typography.body-sm}`, height 52px, cell padding 0 12px, 1px `{colors.hairline}` bottom rule.
- Columns (plan 04): a 32px cover thumbnail (2:3, `{rounded.cover}`), title (one line, ellipsis, full title in a tooltip and as the accessible name), `progress-stepper`, score, type, season, last updated. Under the "All" status chip a `status-badge` column follows the title; the other chips already filter by status. Numbers align right with tabular figures.
- Header: `{typography.caption}` `{colors.ink-subtle}`, sticky under `top-nav`, sortable columns announce `aria-sort`.
- Hover: `{colors.surface-2}`. Selection (bulk actions): a checkbox in the first column, then `{colors.surface-2}`; the checkbox, not the tint, carries the state.


**Detail page, Watch on and Trailers (2026-10-20):**
- **Watch on:** under the list controls in the title block, a `caption` label "Watch on" and a row of 44px logo tiles, one per official streaming service offered **where the viewer is** (AniList's STREAMING links, filtered by the whitelist, its order and each service's regions in `config.streaming`; the region is the user's Settings → Region, else the browser's language): the site's own icon on its brand color, `{rounded.sm}`, no text. Muse Asia and Ani-One Asia (YouTube channels AniList has no entry for) appear in Southeast Asia and India as a letter tile (M, A) that opens a search of the channel for the title, and only for a title AniList lists a YouTube link for. They are the one place third-party color appears in the chrome, and only as the sites' own marks. Each opens that title's page on the site in a new tab; its accessible name is "Watch on {site} (opens in a new tab)", the site name is the tooltip. No tile (and no "Watch on" label) for a title with nothing offered in the viewer's region; the row holds its height while the region is read, so nothing shifts.
- **Trailers:** MAL's PVs first, AniList's single trailer as the fallback. One click-to-play 16:9 player with the video's YouTube thumbnail as the poster (fetched through our /_next/image, so the browser never contacts YouTube before the click; hiding the browser tab pauses the video); with several videos, single-choice `chip`s above it ("PV 1", "PV 2", …) pick one, and after the first play a pick plays at once. Heading "Trailer" or "Trailers".
### List Controls

**`progress-stepper`**: the one-tap core of the product (plan 06 `ProgressStepper`).
- `[ − ]  7 / 12  [ + ]`: each button a 44 × 44px target; the value between them in `{typography.numeric}`, "7 / ?" when the total is unknown.
- Background `{colors.surface-1}`, 1px `{colors.border-control}` border, text `{colors.ink}`, rounded `{rounded.md}`, height 44px.
- "+" is optimistic: the number changes at once and rolls back with a `toast` if the save fails. Reaching the total auto-completes the entry and shows the Completed toast with Undo. Long-press "+" adds 5; tapping the value opens a numeric input for any jump, so long-press is never the only way.
- "−" is disabled at 0, "+" at the total. Changes are announced through `aria-live="polite"` ("Episode 8 of 12").

**`status-select`**: picks the list status (plan 06 `StatusSelect`).
- Trigger: background `{colors.surface-1}`, 1px `{colors.border-control}` border, height 44px, the current status icon plus its kind-aware label ("Watching" / "Reading") and a chevron.
- Menu on `{colors.surface-3}` with a 1px `{colors.hairline-strong}` border: the five statuses, each a 44px option with icon and label, a check on the current one. "Remove from list" sits apart at the bottom in `{colors.danger}` and removes at once with an Undo toast; no confirmation.
- A change that resets data (Plan with progress above 0 resets it to 0, plan 04) applies at once and toasts "Progress reset to 0 · Undo" instead of confirming.

### Selection

One vocabulary for "this one is chosen". **Shape says how many:** one choice is flat and joined (tab, segmented), many choices are separate pills (chip), on/off is a checkbox or a switch, a range is a slider. **A mark says which, never a color:** the selected state is `{colors.surface-3}` fill plus `{colors.ink}` text plus one non-color mark (check, underline, filled thumb). The fill alone is under 1.3:1 against its surface, so it is decoration; the mark carries the state (WCAG 1.4.11). Lavender never marks selection (Do's: lavender only for brand, primary action, links, focus).

Shared: 44px hit area (The 44 Rule), 1px `{colors.border-control}` on every unselected boundary, the shared focus ring, `{colors.ink-tertiary}` label and kept border when disabled, no hover-only information, fill transition 120ms ease-out (none under `prefers-reduced-motion`). Unselected labels use `{colors.ink-muted}`; a hover only lifts the fill to `{colors.surface-2}`.

**`tabs`**: switches a panel (Anime | Manga on /list, detail page sections). 2–5 items.
- Labels `{typography.label}`; selected `{colors.ink}` with a 2px `{colors.ink}` underline, others `{colors.ink-subtle}`. A 1px `{colors.hairline}` rule runs under the row.
- `role="tablist"` with roving tabindex: arrows move and activate, Home/End jump. Selected: `aria-selected="true"`. One row never scrolls: past five items use `segmented` or a select.

**`segmented`**: one choice of 2–4 short options that change how the same content shows (table | grid, title language, sort direction).
- A joined row in a 1px `{colors.border-control}` border, `{rounded.md}`; the selected segment `{colors.surface-3}`, `{colors.ink}`, with a check or its icon filled. Icons never stand alone: each has a visible label (an icon-only segment keeps an `aria-label` and a tooltip, and only where the icon is universal).
- `role="radiogroup"` of `role="radio"`; arrows move and select.

**`chip`** (filter): a pill that toggles one filter.
- Height 44px hit area around a 32px pill, `{rounded.xs}`, `{typography.caption}`-size count after the label ("Completed 12"), 1px `{colors.border-control}`.
- **Multi** (genre, theme, format): selected adds a 16px check before the label and `{colors.surface-3}` fill; `aria-pressed`. Groups carry a visible heading and `role="group"`. Past about 15 chips a group collapses to the first row plus "Show all" and gets a filter field inside.
- **Single** (list status with counts: Watching · Completed · Plan · Paused · Dropped · All): same pill, `role="radiogroup"` semantics, and exactly one is always selected. On phones the row scrolls sideways under a fade; the selected chip scrolls into view.
- Long labels end in an ellipsis with the full text in `title`; counts use tabular figures. Zero-count chips stay selectable.

**`checkbox`**: bulk selection in the list table and form options.
- 20px box, `{rounded.xs}`, 1px `{colors.border-control}`; checked fills `{colors.ink}` with a check in `{colors.canvas}`; indeterminate shows a dash for "some rows". The row tint (`{colors.surface-2}`) is secondary: the box carries the state. Label always visible and clickable.

**`switch`**: an on/off setting that applies at once (NSFW, private profile, show age). No Save.
- 44 × 24px track. Off: transparent with `{colors.border-control}` outline and an `{colors.ink-subtle}` thumb. On: `{colors.ink}` track, `{colors.canvas}` thumb with a check, so the thumb position is not the only cue. Label to the left, state text ("On"/"Off") to the right.
- `role="switch"`, `aria-checked`. A save that fails flips it back and toasts a failure with Retry.

**`slider`**: a number in a range; here the recommendation "Minimum rating" (0–10, step 0.5, default 7; plan 06 `ScoreSlider`).
- Track 4px, unfilled `{colors.border-control}`, filled `{colors.ink-muted}`; 24px thumb `{colors.ink}` inside a 44px hit area. The value shows beside the label and is also an input: arrows ±0.5, PageUp/PageDown ±1, Home/End the ends.
- `role="slider"` with `aria-valuetext` ("7.5 and up"). Drag changes the value live, the query runs on release.

**Current page** (`top-nav`, `bottom-tab-bar`): the item for the page you are on: `{colors.ink}`, `aria-current="page"`, and a 2px underline in the top nav or a filled icon in the tab bar. Others `{colors.ink-subtle}`. A section's sub-pages keep the parent item current.

### Overlays

**`sheet`**: the full entry editor (`ListEntrySheet`: status, progress, total override, score, dates, notes, rewatch) and other multi-field edits.
- Background `{colors.surface-2}`, text `{colors.ink}`, type `{typography.body}`, padding 24px, a 1px `{colors.hairline-strong}` border on its open edges, over a `{colors.semantic-overlay}` backdrop.
- Phone: a bottom sheet with rounded top corners (`{rounded.xl}`), a drag handle, at most 90% of the viewport tall. Desktop: a 480px side sheet from the right.
- A close button (44px) in the header; Esc, the backdrop and the drag handle also close it. Focus moves into the sheet and returns to the trigger on close. Edits save with "Save"; closing with unsaved edits asks once.
- Score input: whole numbers 1–10, or "No score" (PRODUCT.md: keeps MAL sync lossless).
- Slides in over 250ms ease-out; under `prefers-reduced-motion` it appears without movement.

### Recommendations

Shaped 2026-10-15 (Phase 6). The page is `/discover` (plan 05): `[Anime | Manga]` `segmented` (remembered), the `rec-hero` for that kind, then two sections, "New for you" and "Worth a rewatch" / "Worth a reread", each a heading with its `cooldown-button` on the right and a rec grid below (Grid & Container, exception). Preferences open in a `sheet` from a `button-secondary` beside the page title.

**`media-card` rec** (a variant of the grid card; same cover, scrim score badge, ribbon and More):
- Below the cover: the title (two lines), the **reason line**, then up to two `genre-tag`s. No format · year line: the reason is the information that earns the space (PRODUCT.md, "Explain, don't nudge").
- **Reason line:** the pick's first stored reason, `{typography.caption}` `{colors.ink-muted}`, two lines then ellipsis, the full text in `title`. The named part ("Frieren", "Drama, Psychological", "MAPPA") is `{colors.ink}` at weight 500; no icons, no color. Every pick has one; a pick without a reason is not shown.
- **`genre-tag`:** a static label, not a control (no hover, no focus, not a link, so no 44px target): `{colors.surface-2}`, `{colors.ink-muted}`, `{typography.caption}`, `{rounded.sm}`, 20px tall. At most two, the ones the pick matched first; one line, the second drops if it doesn't fit.
- **Plan badge:** a pick already on the plan list (or paused) wears the normal status ribbon ("Plan to watch"), since it is a list entry; the reason line says "On your plan list" when that is its strongest reason. Nothing new to learn.
- **Actions:** the same More circle as every card (always visible on touch, on hover or focus with a mouse). Not on the list: Plan to watch/read · Watching/Reading · a separator · **Not interested**. On the list: the usual status menu. Choosing a status adds the ribbon in place with the normal toast and Undo. Tapping the cover or title opens the detail page (Open). Rewatch / Reread picks are the user's own completed titles: their More is the usual status menu, no Not interested (plan 05: feedback filters New sections only).
- **Not interested:** the card is replaced in place by a **hidden tile** of the same size (no reflow, the row keeps its shape): a 2:3 `{colors.surface-1}` box with a 1px `{colors.hairline}` border, `{rounded.cover}`, holding an eye-off icon in `{colors.ink-subtle}`, "Hidden" in `{typography.label}` `{colors.ink}`, and below the box "You won't see it in New picks." in caption. One action, "Undo", a `button-tertiary` in `{colors.link}`; focus moves to it, and `aria-live` says "{title} hidden". Undo restores the card and returns focus to its More button. After a reload the hidden pick is simply gone from the batch.
- **Generating:** the grid shows 10 skeleton cards in the final layout (cover box, two title bars, one reason bar) with `aria-busy`.

**`rec-hero`**: rank #1 of the chosen kind's New section, the one pick that gets room to explain itself. No carousel and no autoplay: it follows the `[Anime | Manga]` control, so there is never a hidden slide. Pick #1 also stays in the grid (a batch always reads as 10).
- A `{colors.surface-1}` panel, `{rounded.lg}`, padding 24px. When the title has a banner it is a decorative strip across the top of the panel (`alt=""`, 96px tall on phones, 160px from 768px), with no text on it, so no scrim is needed; without one the panel starts at the content.
- Content: the cover (2:3, 112px wide on phones, 176px from 768px; from 768px it overlaps the banner's bottom edge by half its height), then an eyebrow "Top pick · Anime" in `{typography.caption}` `{colors.ink-subtle}`, the title in `{typography.title}`, the meta line (format · year · star score, tabular), up to two `genre-tag`s, both reasons as two lines of `{typography.body-sm}` `{colors.ink-muted}` with the named part in ink, and the synopsis clamped to three lines (phones: hidden below 768px; the detail page has it).
- Actions: `button-primary` "Plan to watch" / "Plan to read" (once the title is on the list it becomes a `status-badge` with the More menu beside it) and `button-secondary` "Open". It is the page's one primary action, so the section `cooldown-button`s in their ready state are the only other lavender, which is allowed: they are the primary action of their section.
- Phones: cover beside the eyebrow, title and meta; reasons and buttons full width below. No hero when the New section has no batch yet, or when no pick in it has both a cover and a synopsis (plan 05: the hero never looks broken).

**First visit and cold start:** with no batch at all, the page is one `empty-state` (sparkles icon, "Picks that explain themselves", one sentence, one `button-primary` "Generate my recommendations", which generates all four sections, each claiming its own cooldown). With fewer than 5 titles of that kind, a quiet note above the New grid: "Rate or import more titles for better picks" and a `button-tertiary` link "Import from MAL". A Rewatch / Reread section with fewer than 10 eligible titles shows what exists and says why ("You've completed 4 manga; more appear as you finish titles"); with none, its own `empty-state`.

**`cooldown-button`**: generates a recommendation section, at most once per 6 hours per section (plan 06 `CooldownButton`; the limit is enforced server-side).
- **Ready:** looks like `button-primary`: "Generate picks".
- **Loading:** same fill, a spinner before "Generating…", `aria-busy="true"`.
- **Waiting** (`cooldown-button-waiting`): `{colors.surface-1}`, 1px `{colors.border-control}` border, label in `{colors.ink}` that gives the absolute time ("Next picks at 14:30"), led by a small ring icon showing the time remaining (decorative, `aria-hidden`). A tooltip gives the full date and time. Set `aria-disabled="true"`, but keep the label in ink, not disabled grey: the time is information, and the honest wait is the point (PRODUCT.md, "Explain, don't nudge"). When it becomes ready, an `aria-live` region says so.

### Home

Shaped 2026-10-15 (Phase 6b). `/home` is the signed-in landing: the page you open to log the next episode, so "+1" is on the first screen with no navigation (PRODUCT.md, "One tap for the common case"). No greeting, no stats; covers carry it. Top to bottom, each a section with an h2 and, where one exists, a "See all" `button-tertiary` link on the right:

1. **Continue watching**, then **Continue reading**: the user's Watching / Reading entries, newest change first, up to 12, as grid `media-card`s with the quick actions (the ribbon's "+1"). Phones scroll a row sideways (snap), from 640px it is a grid: the profile shelves' `MediaRow`. A kind with nothing in progress is left out; with neither, one `empty-state`: "Nothing on the go. This season has a few good ones." and a link to this season on Browse.
2. **Top pick**: the `rec-hero` for rank #1 of the user's newest New batch, whichever kind, and "See all picks" to `/discover` on that kind. With no batch yet, one quiet line and a `button-secondary` "Open Discover": generating stays on `/discover`, where the cooldown is explained.
3. **This Season · Fall 2026**: the catalog's popular titles airing this season (the landing's hourly-cached trending query), up to 12, with the viewer's ribbons and quick actions. "See all" opens Browse on that season.
4. **Recently updated**: the user's last changed entries of any status and both kinds, minus what the Continue rows already show, up to 12. Left out when empty.

Each section streams on its own with skeleton cards in the final layout. Nothing on this page is shared-cached except the catalog part of This Season.

### Settings

Shaped 2026-12-01. Operate mode: someone changes one thing and leaves, or runs the occasional MAL import or sync. One page (`/settings`, max 672px) of short groups: **Profile** (public profile, show my age, birthdate) · **Region** · **MyAnimeList** (account, import a list, sync to MAL, activity) · **Export** · then the `data-sources` line. `/settings/connections` redirects to `/settings#myanimelist`, and the MAL link callback returns there.
- **`settings-group`:** the group name in `{typography.heading}` above a `{colors.surface-1}` panel, `{rounded.lg}`, 16px side padding; rows split by 1px `{colors.hairline}`.
- **`setting-row`:** at least 64px; the label in `{typography.label}` with its `info-tip` on the left, the control on the right (on phones it wraps under the label). Controls inside a panel sit on `{colors.surface-2}`. A full-width note under the row carries outcomes, warnings and field errors, never explanations.
- **`info-tip`:** no help paragraphs on the page; each label's (i) (a 44px button, "About {label}") opens one or two plain sentences on `{colors.surface-3}` with a `{colors.hairline-strong}` border. Click, tap or Enter pins it; a mouse hover peeks; Esc or a press outside closes. The text enters a live region as it opens.
- **Import and sync** open a `sheet` from the row's secondary button ("Import…", "Preview changes"): the existing forms, where the longer details (XML export steps, the merge rule, the conflict choice) belong. The Activity row shows the newest job in one line (title · state, progress while running) and every recent job under "Details".

### Admin

Shaped 2026-10-16 (Phase 7). `/admin` is for one person, the owner, mostly at a desk and sometimes quick-adding from a phone (PRODUCT.md, "Admin"). Operate mode: dense, calm chrome; covers appear only as 32px thumbnails (`{rounded.xs}`). Every page and every action is behind `requireAdmin()`.

- **Shell:** the page title "Admin", then a `tabs` sub-nav: Dashboard · Media · Quick add · Users · Audit log (links, the current one carries `aria-current="page"`; on phones the row scrolls sideways). Pages are tables and forms on the canvas, sections lifted onto `{colors.surface-1}` panels.
- **Dashboard:** catalog counts as a small kind × status table (`{typography.numeric}`), queue depth per queue; "Recent imports", the last 10 `import_run`s (job, provider, started, duration, inserted / updated / skipped / failed, conflicts); "Failed jobs", the last 7 days (queue, time, the error's first line) with a `button-secondary` "Retry" each. No failed jobs is one quiet line, not an `empty-state`.
- **Media:** a filter bar (a GET form: title or `#id` search, kind, status and visibility as selects, "Filter"; it works without JavaScript) over a keyset table: thumb, title + `#id`, format, status, season / year, episodes or chapters, score, updated; "Next page" like Browse. Below 768px the table becomes two-line rows. A row opens `/admin/media/[id]`; "New title" opens the same form empty.
- **Media form:** one column of grouped fields (Titles · Release · Counts · Genres · Synopsis · Images · Flags), `text-input` sizes, inline `text-input-error`s mapped from the server. Kind is fixed after create. Genres use `GenreChips`. Cover and banner are URLs with a live preview at cover ratio. External IDs are read-only links with the note "AniList owns this title: your changes last until AniList's record changes" (the owning provider rewrites a field when its own record next changes; decided 2026-10-16). The synopsis is edited as text (entities decoded, `<br>` as line breaks) and stored through the import sanitizer. Delete sits apart at the bottom, confirmed inline with `button-danger` "Delete title"; a title on anyone's list can't be deleted, and the message says how many lists hold it. Not in v1: editing tags, studios / authors and external IDs, cover upload.
- **Quick add:** one field, "MAL or AniList URL or ID". A pasted URL sets provider and kind; a bare ID uses the provider and kind `segmented` beside it. "Fetch" queues the worker job, and a polite live status line follows it ("Fetching from AniList…"). The result is a read-only preview on `{colors.surface-1}`: cover, titles, format · status · season, dates, counts, genre chips, synopsis, external IDs. One `button-primary` "Add to catalog" saves exactly the fetched record; the preview turns into a success line with Edit title · Open title · Find it in Browse. Already in the catalog: "#123 Title is already in the catalog." with Edit it · Open it, no save. Not found, provider down ("Retry") and an ID conflict (both media linked, no save) are inline messages in place of the preview.
- **Users:** keyset table: @username, display name, role, joined, entries, Active / Disabled (icon + label), a username search. A row's More menu: Disable / Enable (disabling confirms and ends their sessions), Reset password (confirm, then the one-time temporary password in a read-only field with Copy, shown once, never logged), Reset recommendation cooldown. The two confirmations and the password live in a native modal `<dialog>` (focus stays inside while a secret is on screen); the row's outcome is a polite status line beside the menu. The admin's own row has no Disable or Reset password.
- **Audit log:** keyset list, newest first: time, @actor, action, the entity (linked when it still exists) and a `details` disclosure with the diff, one line per field: before → after. Filter by entity type. Passwords never enter a diff.

### Loading and Empty

**`skeleton`**: placeholders that match the final layout exactly (plan 06: no layout shift, CLS < 0.05).
- Cover blocks are 2:3 `{colors.surface-2}` boxes with `{rounded.cover}`; text lines are `{colors.surface-2}` bars at 70% and 40% width with `{rounded.xs}`.
- A 1.2s linear sweep of `{colors.surface-3}` across them; under `prefers-reduced-motion` they stay static. The loading region carries `aria-busy="true"`.

**`empty-state`**: every list, row and tab has one (plan 06 `EmptyState`).
- Background `{colors.canvas}`, padding 48px 24px, centered: a 48px icon in `{colors.ink-subtle}` (the matching status or feature icon), one heading in `{typography.heading}` `{colors.ink}`, one sentence in `{typography.body}` `{colors.ink-muted}`, and exactly one action.
- Covers stay the imagery: where it helps, a row of up to six real covers the action leads to (This Season for an empty Watching tab). No illustrations. The slight playfulness lives in the copy ("Nothing on the go. This season has a few good ones.").

### Feedback

**`button-danger`**: the confirm button of a destructive action, inside its confirmation (remove a custom entry, unlink MAL, admin delete). Everyday removals ("Remove from list") and data-resetting status changes don't confirm; they toast with Undo.
- Background `{colors.danger-fill}`, text `{colors.on-primary}`, type `{typography.label}`, rounded `{rounded.md}`, height 44px, padding 0 14px. The label names the action ("Delete entry"), never "OK".

**`text-input-error`**: a field that failed validation.
- Same surface and size as `text-input`; the border becomes 2px `{colors.danger}`.
- Below the field: the octagon-alert icon and a one-line message in `{colors.danger}` (`{typography.caption}`) that says how to fix it ("Username needs at least 3 characters"). `aria-invalid="true"` and `aria-describedby` point at the message. Server errors map to their fields, as plan 06 requires.

**`toast`**: confirmation of a mutation, with Undo for destructive and automatic actions (auto-complete at the final episode, remove from list).
- Background `{colors.surface-3}`, text `{colors.ink}`, type `{typography.body-sm}`, rounded `{rounded.md}`, padding 12px 16px, 1px `{colors.hairline-strong}` border.
- Layout: semantic icon, one-line message ("Frieren marked Completed"), then one action, "Undo", in `{colors.link}` with a 44px hit area, then a close button.
- **The Undo Never Expires Silently Rule.** Every list change this session (the last 20) sits in an undo history, so a later toast never destroys an earlier Undo. "Undo" in the toast reverts the most recent change and the toast then offers the one before it ("Undo · 2 more"); ⌘/Ctrl+Z does the same from anywhere on the page.
- A toast with Undo stays 20 seconds, the timer pauses while the toast is hovered or focused or the tab is hidden, and only one toast shows at a time (the newest). Plain confirmations without Undo stay 5 seconds. Failures stay until dismissed and offer "Retry". `role="status"` (polite); failures use `role="alert"`.
- Position: bottom-center above the bottom tab bar on phones, bottom-right on desktop.

### Navigation

**`top-nav`** (≥ 768px): sticky bar with the logo left, Browse · My List · Discover in the middle, and search (⌘K), theme toggle and avatar menu right.
- Background `{colors.canvas}`, text `{colors.ink}`, type `{typography.label}`, height 56px. 1px `{colors.hairline}` bottom border once the page scrolls. Current page: see Selection.

**`bottom-tab-bar`** (< 768px): five labelled items, Home · Browse · List · Discover · Profile, each an icon above its label.
- Background `{colors.surface-1}`, text `{colors.ink-subtle}`, type `{typography.caption}`, height 64px plus the safe-area inset, 1px `{colors.hairline}` top border.
- Active item: label and icon in `{colors.ink}`, icon filled instead of outlined, `aria-current="page"`. Color is never the only cue.
- Items share the width equally; each is the full 64px tall, so every target clears 44px. Profile stays current on the user's own profile and on Settings (reached from the avatar menu).
- Fixed to the bottom edge. While it shows, the page gets bottom padding and `scroll-padding-bottom` of 64px plus `env(safe-area-inset-bottom)`, and toasts sit above it.

**`avatar-menu`** (every width, signed in): a 32px `{colors.surface-3}` circle with the username's first letter in `{typography.label}` `{colors.ink}` (no uploaded avatars in v1), inside a 44px hit area; its accessible name is "Account menu for @name". It opens the shared `menu`: @username as a caption header, then Profile · Settings · Admin (admins only) · a separator · Log out.

### Desktop shell

The Windows window (docs/plan/10) swaps `top-nav` and `bottom-tab-bar` for its own chrome; the web is unchanged.

**`title-bar`**: 40px, `{colors.canvas}`, 1px `{colors.hairline}` bottom border, draggable. Back · Forward · logo · search (centered, 32px trigger) · theme · Minimize · Maximize/Restore · Close. Window buttons are 46 × 40 with 1px glyphs like the system's; Close hovers to `{colors.danger-fill}` with `{colors.on-primary}`. Controls here are 32-40px tall (the one exception to the 44 Rule: a pointer-first window with a fixed bar).

**`sidebar`** (signed in): 240px, `{colors.canvas}` with a 1px `{colors.hairline}` right border, so it never flashes a different surface before hydration. Home · Browse · My List · Discover as 44px rows (`{typography.label}`, `{colors.ink-subtle}`); the current one is `{colors.surface-2}`, `{colors.ink}` and a filled icon, never color alone. Bottom: the `@handle` account row, "Data sources" with the four attribution links (`{typography.caption}`, underlined), and Collapse (Ctrl+B). Collapsed it is a 56px icon rail: labels become tooltips and accessible names, the data sources an (i) menu.

### Data sources

**`data-sources`**: the required data attribution, one quiet line: "Data: AniList · MyAnimeList · AniDB · anime-offline-database (manami-project, ODbL)", each name linked to its source, `{typography.caption}` in `{colors.ink-subtle}`, underlined. There is no site footer (removed 2026-12-01): the line closes the landing page (for signed-out visitors) and the Settings page; in the desktop shell the sidebar carries it.

## Do's and Don'ts

### Do

- Reserve `{colors.canvas}` as the backdrop for covers; the faint blue tint is intentional.
- Use lavender ONLY for: brand mark, the primary action ({colors.primary}), links ({colors.link}), the focus ring ({colors.focus-ring}).
- Use the surface ladder for hierarchy. Avoid skipping levels.
- Keep display weights at 600 or below.
- Let covers be the protagonist of every browse section, at 2:3, with their `cover_color` placeholder.
- Show every status with its icon and label; color only reinforces them.
- Give every destructive or automatic action an Undo toast; confirm only what can't be undone.
- Compose buttons with `{rounded.md}` 8px corners.

### Don't

- Don't hard-code a theme's hex value in a component, or name a `-light` key in one: reference the role (Twin Token Rule).
- Don't use `#ffffff` pure white as the light canvas; the faint cool tint mirrors the dark canvas.
- Don't add testimonial, customer-logo, pricing or other social-proof components: none of that evidence exists (PRODUCT.md, Evidence on Hand).
- Don't set text directly on cover art: use the scrim (The Scrim Rule).
- Don't tint chrome to match a cover; the covers carry the color.
- Don't use lavender as a section background or card fill.
- Don't introduce a second chromatic accent. Status and semantic hues are information, not accents (The Semantic Is Not Accent Rule).
- Don't use a status or semantic hue as a fill, background, heading or running text.
- Don't add atmospheric gradients or spotlight cards.
- Don't pill-round buttons.
- Don't remove or dim the focus ring, and don't draw it at partial opacity.
- Don't use a hairline as a control's only boundary: inputs and secondary buttons use `{colors.border-control}`.
- Don't use `#000000` true black as the canvas.
- Don't hide navigation behind a hamburger on phones: use the bottom tab bar.
- Don't hide quick actions behind hover alone: they also open on keyboard focus and from the always-visible More button.
- Don't make long-press the only way to do anything.
