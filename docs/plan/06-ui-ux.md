# 06 — UI / UX

## Route map

| Route | Auth | Render | Purpose |
|---|---|---|---|
| `/` | guest | static shell + covers streamed from a 1h `use cache` entry | Landing |
| `/login`, `/register` | guest | static | Auth forms |
| `/home` | user | dynamic | Dashboard: Continue watching/reading, This Season, latest rec highlight, recently updated. Built in Phase 6b (DESIGN.md "Home"): the signed-in landing; This Season = the catalog's popular titles this season, Recently updated = the user's own changes outside Watching/Reading |
| `/browse` | public | dynamic (cached data) | Search + filters (kind, format, genre, status, season/year, min score, sort). **State in URL** (shareable) |
| `/anime/[id]/[[...slug]]`, `/manga/[id]/[[...slug]]` | public | `use cache` + tag `media:<id>` | Detail: banner, cover, info sidebar, synopsis, relations, "Add to list" editor |
| `/list` | user | dynamic | Own list (see 04) |
| `/discover` | user | dynamic | Recommendations (see 05). Built in Phase 6: preferences sheet, kind switch, hero, two sections per kind with `CooldownButton`; in the header nav and the phone tab bar (Phase 6b) |
| `/u/[username]` | public* | dynamic | Profile + stats (*respects privacy) |
| `/settings` | user | dynamic | Account, appearance, privacy, connections (MAL), rec preferences shortcut. One page since 2026-12-01 (DESIGN.md Settings): Profile, Region, MyAnimeList (account, import and sync in sheets, activity), Export, data sources. `/settings/connections` redirects to `/settings#myanimelist`; reached from the header's "Settings" |
| `/admin/*` | admin | dynamic | Admin panel |

## Navigation

- **Desktop**: top bar with logo · Browse · My List · Discover · global search (⌘K / Ctrl+K command palette) · theme toggle · avatar menu (Profile, Settings, Admin if admin, Log out).
- **Mobile**: bottom tab bar (Home · Browse · List · Discover · Profile), signed in only; guests keep Browse and Log in in the one-row top bar. Search icon in the top bar opens a full-screen search. Built in Phase 6b (DESIGN.md "Navigation").
- **Desktop shell** (Tauri window, `data-shell="desktop"`): a 40 px title bar (Back/Forward, search, theme, window controls) and a collapsible left sidebar replace the top bar and tab bar; the data attribution sits at the sidebar bottom (the web shows it on the landing page and in Settings). Web is unchanged. Details and shortcuts: `10-desktop.md`.
- Global search: debounced 200 ms, trigram + tsvector, top 8 results grouped Anime/Manga, keyboard navigable. Enter → `/browse?q=…&kind=<kind of the top result>`.
- Every media card everywhere supports the same **quick actions**: one learned interaction pattern across the app.

## Key components (build once, reuse)

| Component | Notes |
|---|---|
| `MediaCard` | Cover (`cover_color` placeholder), title (2-line clamp), score, kind/format badge, status ribbon if in the user's list. Variants: `grid`, `row`, `compact` |
| `MediaRow` | Horizontal snap-scroll on mobile, grid on desktop |
| `StatusSelect` | Kind-aware labels (Watching vs Reading) |
| `ProgressStepper` | −/+ buttons, direct input, `7 / 12`. Optimistic. Long-press + for +5 |
| `ListEntrySheet` | Full editor (status, progress, total_override when needed, score, dates, notes, rewatch) |
| `GenreChips` | Multi-select chips grouped by Genre/Theme/Demographic. Keyboard + screen-reader friendly |
| `ScoreSlider` | The recommendation "Minimum rating" filter (05): 0–10, step 0.5, shows the value, default 7. It filters MAL's fractional mean, so half steps stay. Not the user's own score: that is a whole number 1–10 or none (PRODUCT.md, lossless MAL sync), entered in `ListEntrySheet` |
| `CooldownButton` | ready / loading / countdown ring + absolute time tooltip |
| `StatTile`, `StatusBar`, `ScoreHistogram` | Profile stats. Accessible (values in text, not color only) |
| `EmptyState` | Every list/row has a designed empty state with one CTA |

## Design system

1. Pick **one** reference from `awesome-design-md` (suggested: *Spotify*, dark and media-forward, or *Linear*, calm and dense) and copy its `DESIGN.md` to the repo root as the **starting point**.
2. Run `/impeccable init` (writes `PRODUCT.md`: audience = anime/manga fans, tone, constraints). From then on **impeccable owns `DESIGN.md`**. Edit tokens there, not in components.
3. Tokens to CSS variables in `globals.css` for **both** themes: surface levels (bg, surface-1/2/3), text (primary/secondary/muted), accent + accent-contrast, status colors (watching/completed/plan/paused/dropped, each with a non-color cue: icon or label), radius, spacing scale, motion durations.
4. Cover art is the visual star. Keep chrome neutral and let covers carry the color.
5. Typography: one display face + one UI face max, Latin + Japanese fallback stack (`"Noto Sans JP"` for native titles), `font-display: swap`, self-hosted via `next/font`.
6. Motion: respect `prefers-reduced-motion`. Use subtle hover lift on cards, skeleton shimmer and the sheet's slide-in only (DESIGN.md).

## UX rules

- Every mutation gives instant feedback (optimistic) plus a toast with **Undo** for destructive or auto actions (auto-complete, remove from list).
- Skeletons match final layout (no layout shift; CLS < 0.05).
- Forms: inline validation, server errors mapped to fields, disabled submit while pending.
- Accessibility: WCAG 2.2 AA, full keyboard support, visible focus rings, `aria-live` for progress/cooldown changes, 44 px touch targets.
- i18n-ready: all strings go through one `t()` helper from day 1 (English first; Bahasa Indonesia later is cheap).
- Native titles: show romaji by default; a user setting picks English/Romaji/Native title preference.

## Per-page design QA (before marking a page done)
`/impeccable critique` → fix → `/impeccable audit` (a11y, perf, responsive) → `/impeccable polish` → playwright-cli screenshots at 375 px, 768 px and 1440 px in **both themes**.

## `/browse` (Phase 1C)

- URL: `/browse?kind=&q=&format=a,b&genre=slug,slug&status=&year=&season=&score=&sort=&after=`. Invalid values are dropped (never a 400), defaults are not written, lists are sorted and deduped, changing any filter removes `after`. `kind` is always one of anime | manga (tabs, default anime); `season` needs `year` and anime; `year` alone filters `start_year`, with `season` it filters `season_year`.
- Sort: popularity (default) | score | newest. Pagination: keyset, a plain "Next page" link (`after=<cursor>`), no total count, a cursor from another sort is ignored.
- Search: tier 0 prefix full-text (follows the sort, paginates); tier 1 typo fallback (trigram) only when tier 0 finds nothing, one page.
- Genre chips: the `genre` group only; Hentai and Erotica are hidden unless NSFW is on (Phase 2 supplies the setting; until then it is off).
- One client leaf (`BrowseFilters`) writes the URL with `router.replace`; the grid is a Server Component under `<Suspense key=…>`. Page size 48 (`config.pagination.pageSize`).
- Cached with `use cache` + tag `catalog`, `cacheLife('hours')` (genres: days). The worker can't reach Next's cache, so imported changes show within the hour; only admin edits call `revalidateTag('catalog')`.

## Detail pages and the search palette (Phase 1C)

- **Detail** (`/anime/[id]/[[...slug]]`, `/manga/[id]/[[...slug]]`): the id decides, the slug is cosmetic. A stale or missing slug redirects to `/<kind>/<id>/<slug>`; an unknown id, the wrong kind, a private entry, or NSFW (until Phase 2's setting) renders the 404 page. Both happen inside the page's `<Suspense>` (the route streams under Cache Components), so the HTTP status is 200 and the 404 page carries `noindex`; a real 404 status would need a DB lookup in `proxy.ts`, which isn't worth it for a private tracker. Data: one `findMediaDetail` statement (genres, tags, orgs, people, both relation directions as `json_agg`), cached `hours` under `media:<id>` + `catalog`.
- Layout: optional banner (decorative, `priority` when present, else the cover is the LCP image), then on phones a cover beside the title with facts and body full width; from 1024px a side column (cover, facts) and a main column (title, genres, synopsis, tags, related). One DOM, two grid-area layouts. Genres in the `genre` group link to `/browse?genre=`; themes and demographics are plain text. Related titles are grouped by relation from this title's point of view and listed once each, under the most specific relation; they use the `compact` media card.
- **Palette**: `SearchPalette`, a native `<dialog>` (focus trap, Esc, inert page for free) opened by the header button or Ctrl/⌘+K. Combobox pattern (`aria-activedescendant`), results grouped Anime then Manga, up to `config.search.maxResults` (8) per kind, debounced `config.search.debounceMs`. Arrow keys move (the active row shows a return glyph, not just a fill); Enter on a row opens it, Enter without one opens `/browse?q=…` for the kind of the top result (`kind=anime` is the default and is not written, see `/browse` above); the last row, "See all results", does the same for touch. Data: `GET /api/search?q=` (Zod-parsed, public, no per-IP rate limit until Phase 2), `searchCatalog` cached `hours`.
- Until Phase 2 builds the full `top-nav` and bottom tab bar, `SiteHeader` is a minimal bar: logo, Browse, search.

## List controls (Phase 3)

- Shaped 2026-10-14 (DESIGN.md already specified the parts). Quick actions sit on **grid cards** (`/browse`) and the **detail page** (StatusSelect + stepper + score + Edit; the score select added 2026-12-01). Compact rows (relations, palette) stay links: the palette is a combobox. `/list` rows get the stepper with the list page.
- Adding: the menu offers **Plan / Watching** only (plan 04); "More options…" opens the sheet. Guests get no card actions; the detail page says "Log in to add this to your list".
- The catalog grid stays shared-cached. The page reads the viewer's list state for the cards on screen in one query (`findListStates`, PK lookups) and passes it to one client leaf per card (`CardActions`), so `MediaCard` itself stays a Server Component and the landing page never loads the list code.
- The **undo history** (last 20, ⌘/Ctrl+Z) and the toast live in `src/app/(app)/layout.tsx`: they survive client navigation inside the app and end with the tab. Undo re-sends the entry's previous state (`restoreListEntry`), which the server re-checks.
- Optimistic updates run the same pure rules as the server (`server/list/rules.ts`); the action's `refresh()` brings the real state back in the same response.
