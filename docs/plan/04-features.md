# 04 — Features (auth, admin, list, profile, landing, theme)

## 4.1 Auth — username + password

- Better Auth with the `username` plugin. No email in v1. Better Auth still requires a unique `email` per user, so the server fills in `<username>@users.invalid` (the `.invalid` TLD can't receive mail, RFC 2606). Users never see or type it; a real address can replace it once email or OAuth lands.
- Register: username (3–20, `[a-z0-9_]`, case-insensitive unique, reserved: `admin`, `api`, `settings`, route names…), password (min 10, checked against a small common-password list), optional display name. Enforced in Better Auth's `before` hook on `/sign-up/email` (`server/auth/credentials.ts`), which also refuses unknown body keys. The same hook refuses a reserved name in a later rename through `/update-user`; the username plugin's own validator only checks the format, because it also runs at sign-in, where the seeded admin's reserved name must pass.
- Password hashing: Better Auth default (scrypt). Do not roll your own.
- Sessions: DB-backed, httpOnly + `Secure` + `SameSite=Lax` cookie, 30-day sliding expiry. "Log out all devices" in settings.
- Rate limit: Better Auth's built-in limiter with **database storage** (`rate_limit` table): 5 sign-in attempts/min and 3 registrations/hour, **per IP** (its key is IP + path; per IP is stricter than per IP+username, decided 2026-10-14). The limiter only runs on HTTP requests to `/api/auth/*`, so the login and register forms post there directly (client leaves), not through a server action. Behind Funnel the client IP comes from a single-entry `X-Forwarded-For`; a request whose header has several entries falls into one shared bucket.
- Guards: `requireUser()` and `requireAdmin()` in `server/auth/guards.ts`, called inside every action and handler. A guest is redirected to `/login`; a non-admin gets a 404 from `requireAdmin()`. A user with `disabled_at` set counts as signed out. Pages guarded at the top level set `export const instant = false` so the redirect or 404 is a real status, not a streamed one. `proxy.ts` is not a guard: since Phase 6b its only job is sending a signed-in visitor from `/` to `/home`, from the session cookie's presence (a stale cookie ends on `/login` through `/home`'s `requireUser()`).
- **Later (no rewrite needed):** add `socialProviders: { google, twitter }` plus account linking in settings. The UI keeps a slot for "Continue with…" buttons behind a feature flag.

## 4.2 Admin account

- `scripts/seed-admin.ts` (idempotent) reads `ADMIN_USERNAME` / `ADMIN_PASSWORD` (20+ chars) from env and creates or updates that user with `role = 'admin'`: a re-run resets the password to the env value and clears `disabled_at`. It writes Better Auth's `user` + `credential` account rows directly (`server/auth/repo.ts`, password hashed with Better Auth's own `hashPassword`), so the sign-up rules, including the reserved-name check, don't apply to it. Prod runs it in the `migrate` service after the migrations (08). Credentials live **only** in the server's `.env`, never in the repo.
- The admin logs in through the normal login form. Admin UI lives under `/admin` and is gated by `requireAdmin()` on every page **and** every action.
- Optional later: TOTP 2FA for admin (Better Auth `twoFactor` plugin).

### Admin panel scope
| Page | Capabilities |
|---|---|
| Dashboard | Catalog counts by kind/status, last `import_run`s, failed jobs (retry button), queue depth |
| Media | Search/filter table (keyset paginated). Create/edit/delete media: titles, kind, format, status, season/year, dates, episodes/chapters, genres (multi-select), tags, studios/authors, synopsis, cover (URL or upload), external IDs, NSFW flag |
| **Quick add upcoming** | Paste a MAL or AniList ID/URL → fetch + prefill form → review → save. This is the fast path for new or upcoming titles |
| Bulk import | Upload JSON/CSV (schema documented in the page) → validate → preview → commit |
| Jobs | Trigger seasonal import, refresh releasing, full re-seed, recompute bayes |
| Duplicates | Conflicts from identity resolution → side-by-side → merge (repoints `list_entry`, `rec_item`, external IDs in one transaction) |
| Custom entries | User-made private entries → promote to public catalog (or link to an existing media and migrate) |
| Users | List, disable/enable, reset password (shows a one-time temp password), reset rec cooldown |
| Audit log | Every admin mutation with a diff |

Every catalog edit fires `updateTag('media:<id>')` and `updateTag('catalog')` (Next 16: the read-your-writes form of `revalidateTag` inside a server action) plus the relevant list tags.

**v1 scope (decided 2026-10-16, DESIGN.md "Admin"):** Phase 7 builds Dashboard, Media, Quick add, Users and Audit log; Bulk import, Jobs, Duplicates and Custom entries are Phase 7b (09), built 2026-10-18: bulk import takes JSON or CSV in the media form's own fields and writes all rows or none; Jobs refuses importers outside prod; a merge moves lists (a user who listed both keeps the keeper's entry), recommendations, external IDs, tags, orgs, people and relations, then deletes the loser; Custom entries promote in place (the owner's list entry stays) or link through the merge. Open conflicts stay listed while both titles exist (there is no "not a duplicate" dismissal yet). An admin edit to a provider-owned title is a plain update: it lasts until the owning provider's record next changes (03, "Field ownership"), and the form says so. Quick add shows a read-only preview of the fetched record and saves exactly that record through the importer, so the daily refresh keeps it current; corrections go through the edit form. The media form leaves tags, studios/authors, external IDs and cover upload for later. Built 2026-10-16: a hand-made title ("New title") has no external ID, so no provider refreshes it; the edit form names the owning provider; kind is fixed after create (the repo refuses a form whose kind differs); a listed title can't be deleted (the count says why). Users: disabling and a password reset end every session at once (no Better Auth cookie cache); the temporary password is 12 random bytes, base64url, shown once and never in the audit log; the admin's own row has no Disable or Reset password.

## 4.3 User AniManga list

### Adding entries
- From anywhere a media card appears: **status quick-picker** (one click → any of the five statuses; changed 2026-12-01, was Plan / Watching only), plus a full editor sheet. The detail page also sets **your score** in place (1–10 or none); cards don't.
- **Manual custom entry**: when a title isn't in the catalog, "Can't find it? Add custom". This creates a `visibility='private'` media owned by the user with minimal fields (title, kind, format, total episodes/chapters optional). It's excluded from recommendations, included in stats, and can be promoted by an admin. Built in Phase 3 as `/list/custom` (linked from `/list` and from Browse's empty search, title prefilled): title, kind, format, total (optional) and the starting status, which runs the normal status rules (Completed needs a total). Custom titles have no detail page (06: private media is not found there), so list rows and cards show them unlinked with a "Custom" tag. Removing one keeps its media row so Undo works; deleting it comes with Phase 7's promotion flow.
- **Import from MAL**: see 03.

### Status & progress rules (in `list/service.ts`, unit-tested)
| Action | Rule |
|---|---|
| Set `current` | `started_at ??= today`. Progress is editable via the stepper (−/+ and direct input) |
| Progress reaches the total (catalog total or `total_override`) | Auto-set `completed`, `finished_at ??= today`, toast with **Undo** |
| Set `completed` | `progress = total`. **If the total is unknown** (airing, unknown, or custom entry), ask the user for **"max episode/chapter"** → store in `total_override` |
| Set `planning` | `progress = 0`. If progress was > 0, no confirm: a toast with **Undo** restores it (DESIGN.md, undo history) |
| Set `dropped` / `paused` | Keep progress |
| Progress > known total | Rejected (validation error), unless the media is `releasing` and the total is null |
| Progress > 0 on a `planning` entry | Becomes `current`, `started_at ??= today` |
| Rewatch / reread | "Start rewatch" on a completed entry → `is_repeating = true`, progress 0, status stays `completed` (MAL keeps it so). When it finishes, `repeat_count += 1`, `is_repeating = false`, the first `finished_at` is kept |
| Score | 1–10, optional; a half-star UI is not used (keeps MAL sync lossless) |

All mutations are server actions (`src/app/list/actions.ts`) with **optimistic UI** (`useOptimistic`). User data is never cached, so they call `refresh()` (the current route re-renders in the same response); Phase 5 adds `updateTag('profile:<userId>')` once the stats are cached. Undo sends back the `previous` entry the action returned (null = it was just added, so Undo removes it); the server re-checks it against the total. Rows change under a row lock (`SELECT … FOR UPDATE`), so two tabs never lose a write. "Today" is the date in Asia/Jakarta.

### List page `/list`
- Tabs: **Anime | Manga**. Status filter chips with counts: Watching/Reading · Completed · Plan · Paused · Dropped · All. Default: Anime, Watching.
- Views: **compact table** (default on desktop: cover thumbnail, title, progress stepper inline, score, type, season, updated; a status column only under the "All" chip) and **grid** (covers). Below 1024px the table's rows become the two-line `row` card (DESIGN.md). The chosen view is remembered per user (`user.list_view`, saved by a server action).
- Sort: last updated (default), title, score, progress, start date (one Sort menu at every width; on desktop the Title, Progress, Score and Updated column headers are links that sort by that column, and a second click reverses it (`reverse=1` in the URL, an arrow and `aria-sort` on the sorted header); picking a sort from the menu resets the direction). Text filter within the list (title contains, romaji or English).
- State in the URL: `/list?kind=&status=&sort=&reverse=&q=` (defaults not written, invalid values dropped). Keyset pagination, 50 per page (`config.list.pageSize`), "Load more" appends the next page rendered by a server action (`load-more.tsx`). Lists over 1k entries stay fast: measured on a 2,000-entry list (demo_reader, `pnpm seed:dev`), each of the page query and the chip counts takes < 10 ms DB time.

## 4.4 User profile `/u/[username]`

Header: avatar, display name, @username, **joined date**, **age** (only if `show_age`), MAL badge (linked username). For the owner: **"Sync to MAL" button** (disabled with a tooltip if MAL isn't linked → link CTA) and "Import from MAL".

Stats (one SQL aggregate per kind, cached with tag `profile:<userId>`):
- **Anime**: total entries, per-status counts (stacked bar), episodes watched, **days watched** = Σ(progress × coalesce(duration_min, 24)) / 1440, mean score, score distribution (1–10 histogram), top 5 genres.
- **Manga**: total, per-status, chapters read, volumes read, mean score, top genres.

**"This Season" preview** (current season derived from today's date in Asia/Jakarta: Jan–Mar winter, Apr–Jun spring, Jul–Sep summer, Oct–Dec fall):
- Row 1: **Currently watching** that are this-season anime (cover, progress `7 / 12`, next-ep stepper for the owner).
- Row 2: **Completed** this-season anime.
- Manga has no seasons → a "Currently reading" row (top 6 by last updated).
- Empty state → "Browse Fall 2026" CTA.

Privacy: profile public by default. Setting: public / private (only you). Stats are hidden when private.

**Built (Phase 5, 2026-10-15):** `/u/[username]` is public (guests too) and renders in a Suspense like the detail pages. A private profile, an unknown name and a disabled account all show the 404 page to everyone but the owner (the owner sees it with a "Only you can see this page" note). Stats are one aggregate per kind (`server/profile/repo.ts`, the user's entries read once in a CTE), cached with `use cache`, tag `profile:<userId>`, `cacheLife('minutes')`: the list server actions call `updateTag`; the worker (MAL import and sync) can't reach Next's cache, so those changes show within minutes. The cache key is the user id, so entries are never shared between users, and visibility is checked before the cached call. "Days watched" counts `progress × duration_min` with `profile.defaultEpisodeMinutes` (24) when the catalog has no duration; top genres use the `genre` group only (themes and demographics are not genres). "This Season" (also Phase 5): the current season from `currentSeason()` (Asia/Jakarta), up to `profile.shelfSize` (12) titles per row, newest change first, read per request (not cached). Rows reuse `MediaCard`: the owner gets the normal quick actions (the +1 is the "next-ep stepper"), others a read-only ribbon (`EntryRibbon`); phones scroll a row sideways, from 640px it is a grid. "Currently reading" is the 6 newest `current` manga. Empty: "Browse Fall 2026" links to `/browse?year=2026&season=fall`. Privacy lives at `/settings` ("Public profile" and "Show my age" switches that apply at once, a Save for the birthdate; the birthdate must be a real day from 1900 to today and is never shown, only the age). `/settings/connections` is linked from it. The owner's header buttons ("Sync to MAL", "Import from MAL", or "Link MyAnimeList…") all open `/settings/connections`: the logic stays there.

## 4.5 Landing page `/` (guests; signed-in users are redirected to `/home`)

**Phase 6b (2026-10-15):** login and sign-up go to `/home`, and `src/proxy.ts` redirects `/` to `/home` when a Better Auth session cookie is present; log out still lands on `/`.

**Built in Phase 2 (2026-10-14), minimal version:** no redirect yet (there is no `/home`); the hero CTAs are "Create account" and "Log in" (MAL import doesn't exist yet); the three feature blocks are text with a "Coming soon" tag each (list, MAL and recommendations all land in Phases 3–6), no screenshot. The headline, blocks and closing banner are the static shell; the cover collage (12 covers) and the trending strip stream in behind Suspense from one `use cache` query (`trendingThisSeason()`, `cacheLife('hours')`), after `connection()` so `next build` never needs the database. Revisit this section when `/home`, MAL import and Discover exist.


1. Hero: one-line value prop + "Create account" / "Import from MyAnimeList" CTAs + a collage of this season's covers (real catalog data).
2. **Trending this season** strip (static, ISR every hour).
3. Four feature blocks, text only (updated 2026-10-21: the "Coming soon" tags are gone, everything shipped): *Track everything* (list, progress, rewatch count), *Bring your MAL* (import, sync, XML export), *Recommendations that explain themselves*, *Find where to watch* (PVs, Watch on).
4. Data attribution line at the end of the page (there is no site footer; Settings carries it for signed-in users).
Rendered statically; zero client JS except the theme toggle.

## 4.6 Light / dark mode

- `next-themes`, `attribute="data-theme"` (DESIGN.md, Toggle-ready mapping), default `system`, toggle (System / Light / Dark, a `segmented`) in the navbar from 768px as icons with labels as `aria-label` + tooltip; phones have none (the top bar has no room) and follow the system theme.
- All colors are CSS variables defined in `globals.css` from DESIGN.md tokens. No hard-coded `bg-white`/`text-black` in components (lint rule via a Tailwind class blacklist or code review).
- `suppressHydrationWarning` on `<html>`; no flash of the wrong theme.
- Both themes must pass WCAG AA contrast. `/impeccable audit` checks this per page.
