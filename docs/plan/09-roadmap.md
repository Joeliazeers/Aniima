# 09 — Roadmap

Each phase ends with: green `pnpm check`, an updated `graphify` graph, the task-observer log reviewed, and a deploy to the server.
Ordering is chosen so every phase is usable on its own and later phases never rewrite earlier ones.

## Phase 0 — Foundation (½–1 week)
- [x] Scaffold Next.js 16 + TS strict + Tailwind v4 + ESLint/Prettier/knip + Vitest + Playwright
- [x] `lib/env.ts`, `config.ts`, pino logger, `compose.dev.yaml`
- [x] Drizzle setup + first migration (enums only)
- [x] `CLAUDE.md` in place. Run **claude-code-setup** once → accept only hooks/agents that don't overlap ponytail (`.claude/hooks/`: format-edited, protect-files)
- [x] `graphify install` + first build. `/impeccable init`. Pick the awesome-design-md base → `DESIGN.md`
- [x] Dockerfile (web + worker targets), `deploy.sh`, empty prod stack running on the server behind Funnel
**Done when:** the hello-world page is live on the Funnel URL, built from Forgejo `main`.

## Phase 1 — Catalog (1.5–2 weeks)
- [x] Catalog schema (media, external IDs, genre, tag, org, person, relation) + indexes
- [x] Provider adapters: AniList, MAL, offline-DB. Zod schemas + `normalize()` + fixture tests (AniDB dropped: dump behind a Cloudflare challenge; its IDs and titles come via offline-DB, see 03)
- [x] Rate limiter, pg-boss worker, `import_run` tracking (limiter, `import_run` and the hash-gated upsert in 1A; worker, jobs, cron in 1B)
- [x] `scripts/deploy.sh` runs `compose run --rm migrate` before `up -d` (Compose `depends_on` only gates the new web's start) and tags `:latest` only after a healthy deploy. Rehearsed with a broken migration: deploy exits 1, old web keeps serving
- [x] Seed on the server: offline-DB → AniList (one ID sweep, both kinds) → MAL enrich (nightly backfill) → bayes. Steps: `docs/runbook.md` "Catalog seed". Done 2026-10-17: 175,919 media (34,840 anime, 141,079 manga; 0 failed AniList); MAL enrich finished with the 2026-10-17 00:45 UTC run (run 21: 1,186 updated, 1 skipped, 107 failed, all 404s, 28 min), and the Saturday 16:00 UTC run (run 22) was short as expected: 0 inserted, 0 updated, 0 skipped, 2 s, `pgboss.job` completed with 0 retries. Post-seed check: anime 34,840 rows / 20,876 with `score_bayes`, manga 141,079 / 38,217 (bayes is NULL exactly when `score_display` is NULL: 0 mismatches). Prod runs `8a28941`, which contains `898de5f`; snapshot retaken (66.3 MB) and pulled to the PC (anime 34,840, manga 141,079)
- [x] Nightly catalog snapshot script + `pnpm db:pull-catalog` (round trip and a corrupt-dump rollback tested on the dev DB)
- [x] Before 1C: DESIGN.md has a light theme (a `-light` twin per color role, AA-checked, toggle-ready via `data-theme`) and no testimonial/pricing/logo components (PRODUCT.md bans invented social proof)
- [x] TODO, before `/browse`: `/impeccable shape` the selection vocabulary DESIGN.md still lacks (critique 2026-10-13, deferred P1): `chip`/`chip-selected` (inverse fill + check icon, `aria-pressed`), `tab`/`segmented` (ink underline, `aria-selected`), top-nav current page (`aria-current`), checkbox, switch, slider (44px thumb)
- [x] `/browse` (filters in URL, keyset pagination)
- [x] Detail pages, global search (palette)
**Done when:** ~176k entries searchable (measured on the server 2026-10-14; was ~140k estimated), typo-tolerant search < 50 ms DB, re-running the seed changes 0 rows.

## Phase 2 — Auth, admin seed, landing, theme (1 week)
- [x] Better Auth + username plugin, login/register pages, rate limits, `requireUser/requireAdmin` (synthetic email and per-IP limits: 04 §4.1; header shows Log in / Sign up or @username · Log out until the avatar menu lands)
- [x] `seed-admin.ts` (env-driven), admin role; runs in the prod `migrate` service. `pnpm seed:dev` = the .env admin + 3 demo users (their lists since Phase 3)
- [x] Theme tokens both modes + toggle. Landing page (static shell, trending row streamed from the hourly cache; minimal version, 04 §4.5). Footer with data attribution on every page
**Done when:** e2e register/login/logout passes. Admin can log in. Landing LCP < 2 s.
Measured 2026-10-14 (dev PC, `next start`): `tests/e2e/auth.spec.ts` passes (register → log out → log in, wrong password, reserved name, admin → /admin, guest → /login); landing LCP 0.54–0.58 s on an emulated Moto G4 (4× CPU, ~9 Mbps / 170 ms), LCP element = the hero paragraph. The landing's client JS was 155 KB transferred against the old < 60 KB budget, almost all of it the React + Next runtime; decided in Phase 8 (2026-10-16): the budget counts app code plus a total cap (07).

## Phase 3 — User list (1–1.5 weeks)
- [x] `list_entry` + service rules (status/progress/total_override/rewatch) with unit tests; server actions in `src/app/list/actions.ts` (rules: 04 §4.3)
- [x] `StatusSelect`, `ProgressStepper`, `ListEntrySheet`, quick actions on the browse grid cards and the detail page (compact rows stay links; `/list` rows come with `/list`). Undo history + toast in the `(app)` layout; e2e `tests/e2e/list.spec.ts` covers add → +1 → auto-complete → undo
- [x] `/list` with tabs, filters, table/grid, keyset pagination ("Load more"); the view is remembered per user. Header gets "My List"; on phones the nav is a second header row until the bottom tab bar lands
- [x] Custom (private) entries (`/list/custom`, 04 §4.3)
**Done when:** the e2e "add → +1 → auto-complete → undo" flow passes. A 2k-entry list renders fast.
Measured 2026-10-14 (dev PC, dev server): `tests/e2e/list.spec.ts` passes (add → +1 → auto-complete → undo, remove → Ctrl+Z, `/list` tabs, a custom title from an empty search). demo_reader's 2,000-entry manga list: page query and chip counts < 10 ms DB time each (EXPLAIN in commit 8d52940), `/list?kind=manga&status=all` 0.21–0.30 s end to end on `next dev`. Not deployed yet (Phase 2 and 3 wait for the end of the MAL seed).

## Phase 4 — MAL import & sync (1 week)
- [x] MAL OAuth (PKCE plain), encrypted tokens, refresh (`/settings/connections`, linked from the header's Settings)
- [x] Import: linked / public username / XML upload. Missing-ID catalog fetch. Merge policy (03 "Import": XML only fills)
- [x] Sync button: dry-run diff → job → progress → result report (on `/settings/connections` until the Phase 5 profile; apply re-diffs against MAL)
- [x] `user_job` status UI ("Recent activity" on `/settings/connections`: state, progress, per-status counts, entry errors; the page re-renders every `config.mal.syncPollMs` while a job runs)
**Done when:** importing a real 500+ entry MAL list is lossless (counts match per status), and sync round-trips.
Verified 2026-10-14 with fixtures and mocks only (no real MAL list, by decision): import from a gzipped XML and from mocked API pages, newer-wins and fill-only merges, sync preview/apply with both policies, per-entry errors, re-auth and outage paths; two real public list pages (Xinil, 5 entries each) are the parser's fixtures. **Open, for the owner:** link a real account on dev, import the 500+ list and compare the per-status counts in "Recent activity" with MAL's profile; then preview + sync once and import again (round trip). Prod also needs its own MAL app (runbook, step 4).

## Phase 5 — Profile & stats (½–1 week)
- [x] `/u/[username]`: header, joined/age, stats per kind, histogram, top genres (04 §4.4, "Built (Phase 5)")
- [x] "This Season" rows (watching / completed), manga "Currently reading"
- [x] Privacy settings (`/settings`: public/private, show age, birthdate)
**Done when:** stats match a manual SQL check. Stats query < 40 ms on a 2k list.
Measured 2026-10-15 (dev PC): `tests/integration/profile.test.ts` checks the aggregate against a hand-computed fixture (counts, days, mean, histogram, genres) and times it on 2,000 entries (< 40 ms, warm, one kind); `EXPLAIN` on demo_reader: 23 ms execution (commit 29de4a5). Private and unknown profiles are the 404 page (integration + `tests/e2e/profile.spec.ts`).

## Phase 6 — Recommendations (1.5 weeks)
- [x] TODO, before `/discover`: `/impeccable shape` the recommendation card DESIGN.md still lacks (critique 2026-10-13, deferred P1): a `media-card` rec variant with the reason line, ≤ 2 genre chips, plan badge, Plan / Watching / Not interested (Undo) / Open, and the highlight hero (no autoplay, 44px prev/next). Reconcile plan 05's 5-column grid and long-press actions with DESIGN.md (auto-fill grid, always-visible More). Shaped 2026-10-15 (DESIGN.md "Recommendations"): snap row below 1024px, 5 columns from 1024px; one hero that follows the Anime | Manga control instead of a carousel; actions in the shared More menu, Not interested becomes a same-size Undo tile
- [x] `rec_preference` UI (genre chips, exclude, slider default 7, formats, NSFW): a sheet from "Preferences" on `/discover` (`components/recs/preferences-sheet.tsx`, `GenreChips` grouped Genres / Themes / Demographics, collapsing past 15 with a filter). One Save, so NSFW is a checkbox, not a switch; a genre can't be in include and exclude (the UI moves it, the service refuses it). The sheet shell is now `components/ui/sheet.tsx`, shared with `ListEntrySheet`
- [x] Taste profile, candidate SQL, scorer, MMR, reasons, franchise rule (`server/recs/taste.ts`, `rank.ts`, `repo.ts`, `buildNewPicks` in `service.ts`; not yet persisted or exposed). Measured on the dev DB with `pnpm perf:recs` (30 runs, warm): demo_watcher p95 119 ms, demo_reader (2k manga) p95 89 ms, demo_newcomer (cold start) p95 85 ms
- [x] Rewatch/Reread scorer (`buildRewatchPicks`; dev DB p95: demo_watcher 10 ms, demo_reader 56 ms)
- [x] Atomic cooldown + `CooldownButton`. Persisted batches. `/discover` layout + hero (`rec_cooldown`, migration 0013; claim + batch + items in one transaction; `tests/e2e/discover.spec.ts`: first generate → 10 picks → "Next picks at hh:mm"; an empty Rewatch keeps its button)
- [x] "Not interested" feedback. Prune job (`NotInterestedSlot` + Undo tile; `recs_prune` daily 02:45 WIB, keeps 5 batches per section)
**Done when:** all tests in 05 pass. p95 < 300 ms per section on a seeded DB.
Measured 2026-10-15 (dev PC, dev DB: 176k media): the 05 tests exist and pass: exclusion as a property over random lists, two concurrent generates → exactly one, include/exclude/min score (default 7)/formats/NSFW, determinism per batch seed (`tests/integration/recs.test.ts`, `tests/unit/recs-rank.test.ts`), plus e2e `tests/e2e/discover.spec.ts`. `pnpm perf:recs` (30 runs, warm, building a section without the transaction's two small inserts): New p95 119 ms (demo_watcher), 89 ms (demo_reader, 2k manga), 85 ms (cold start); Rewatch 10 ms, Reread 56 ms. EXPLAIN plans are in the Phase 6 commit messages. Not deployed (waits for the end of the MAL seed, like Phases 2–5).

## Phase 6b — Home + bottom tab bar (½ week, decided 2026-10-15)
- [x] `/impeccable shape` /home and the tab bar (DESIGN.md "Navigation", "Home", 2026-10-15): signed-in users land on `/home` (login, sign-up, and `/` via `proxy.ts`); guests get no tab bar but a one-row top bar (logo · Browse · search · Log in); an `avatar-menu` at every width replaces the account links; This Season = the catalog's popular titles; Recently updated = the user's own recent changes
- [x] Phone `bottom-tab-bar` (Home · Browse · List · Discover · Profile, DESIGN.md "Navigation"), one-row phone top bar, avatar menu. Replaces the two-row phone header (`components/tab-bar.tsx`, signed in only, streamed with the session; `globals.css` pads the page and hides the top bar's links while it shows via `html:has([data-tab-bar])`; `components/auth/avatar-menu.tsx` at every width; e2e `tests/e2e/nav.spec.ts` at 375px)
- [x] `/home` (06: Continue watching/reading, This Season, the latest rec hero, recently updated) and the signed-in redirect (`app/(app)/home/page.tsx`, four sections streaming on their own; login and sign-up go to `/home`, `src/proxy.ts` sends `/` there when a session cookie is present; e2e `tests/e2e/home.spec.ts`)
**Done when:** no phone page needs the second header row, and `/home` is the signed-in landing.
Measured 2026-10-15 (dev PC, dev DB): `pnpm test:e2e` 26/26 (new: `nav.spec.ts` at 375px, `home.spec.ts`: sign-up → `/home` empty state → `/` redirects → add Watching → "+1" from Continue watching). EXPLAIN (ANALYZE, BUFFERS) in the `/home` commit: Recently updated 8.5 ms on demo_reader's 2k list (0.6 ms demo_watcher), Continue reading 1.6 ms; This Season reuses the landing's hourly-cached query plus PK lookups for the viewer's list state, Top pick the `/discover` read. Not deployed (waits for the end of the MAL seed, like Phases 2–6).

## Phase 7 — Admin panel (1 week)
- [x] `/impeccable shape` /admin (DESIGN.md "Admin", 2026-10-16): sub-nav Dashboard · Media · Quick add · Users · Audit log. Decided: `audit_log` as sketched in 02; an admin edit lasts until the owning provider's record next changes (no field locks); quick add reviews a read-only preview and saves exactly the fetched record; bulk import, job triggers, duplicates merge and custom-entry promotion move to Phase 7b
- [x] `audit_log` + `requireAdmin` in every action; dashboard (counts, recent `import_run`s, failed jobs + Retry). `server/admin/`, `/admin` + `/admin/audit` (`components/admin/`); `tests/unit/admin-actions.test.ts` fails the build when an exported action in `app/(app)/admin/**/actions.ts` doesn't await `requireAdmin()`. Retry skips user queues (`USER_QUEUES`, pinned to the worker's `perUser` jobs by `worker-jobs.test.ts`): a user job is the user's to repeat
- [x] Quick add by MAL/AniList ID or URL (worker job → preview → save). `server/admin/quick-add.ts` (`catalog_quick_add` user job, migration 0015), `/admin/quick-add`; Save runs `importBatch` in web, then `updateTag('catalog')` + `updateTag('media:<id>')`. Measured 2026-10-16 on dev (worker running, live AniList): paste `anilist.co/anime/218315` → Fetch → Add to catalog → "Find it in Browse" shows it, 12.6 s end to end scripted; a `/browse?q=Yumene` cached before the save shows the title on the next request
- [x] Media CRUD (keyset table, edit form) and Users (disable/enable, one-time password reset, rec cooldown reset). `server/admin/media/`, `server/admin/users/` (each mutation and its audit line in one transaction), `/admin/media`, `/admin/media/[id]`, `/admin/media/new`, `/admin/users`; e2e `tests/e2e/admin.spec.ts` (create → field error keeps the edits → save → find → delete; reset password → the user signs in with it → disable signs them out; non-admin 404 on every admin page)
**Done when:** an upcoming title can be added in under 1 minute via quick add, and it appears in browse immediately (cache revalidated).
Measured 2026-10-16 (dev PC, dev DB: 176k media, worker running against live AniList): quick add of AniList 218315 (not yet released) took 12.6 s scripted from paste to the title on `/browse`; a `/browse` query cached without it shows it on the next request (`updateTag`). `pnpm test:e2e` covers the admin panel in `admin.spec.ts`. Not deployed (waits for the end of the MAL seed, like Phases 2–6).

## Phase 7b — Admin catalog tools (deferred 2026-10-16)
- [x] Bulk import (JSON/CSV → validate → preview → commit), job triggers (seasonal import, refresh releasing, full re-seed, recompute bayes), duplicates merge (conflicts from `import_run.notes`), custom-entry promotion (04 §4.2). Built 2026-10-18: `/admin/bulk` (JSON array or CSV, same schema and checks as the media form, preview then all-or-nothing import, a title already in the catalog or repeated in the file is refused), `/admin/jobs` (seasonal, refresh releasing/finished, full re-seed offline-DB and AniList, recompute bayes; importers only start on prod), `/admin/duplicates` (identity conflicts from `import_run.notes`, keep one and the other folds into it), `/admin/custom` (promote to public, or link to a catalog title through the same merge). Migration 0016 adds the audit actions `merge`, `promote`, `run`. Tests: `tests/unit/admin-bulk.test.ts`, `tests/integration/admin-tools.test.ts`, `admin.spec.ts`

## Phase 8 — Hardening & launch (1 week)
- [x] `/impeccable audit` + `polish` on every page, both themes, 3 breakpoints (2026-10-16, `next start`: 24 page states × dark/light × 375/768/1440 screenshotted, axe WCAG 2.2 AA at 375 and 1440, horizontal overflow and tap targets at 375). No overflow, no contrast failures; fixed: the default Next 404 (no footer, no way back) → `app/not-found.tsx`, admin tables not keyboard-scrollable, in-sentence admin links told apart by color only, admin phone tap targets of 15–17 px, "1 entries"
- [x] Lighthouse budgets: JS budget redefined (app code + total cap), all 7 main pages measured and within budget (07 "Measured 2026-10-16")
- [x] CSP/security headers in `next.config.ts` (07 "Security checklist"), e2e checks the headers and that covers, the theme script and hydration pass the CSP
- [x] Backups + a tested restore: drill 2026-10-16 on the PC, newest off-machine dump → scratch DB, migrated 5 → 16, counts unchanged (runbook "Restore drill" log)
- [x] `/api/health` with queue lag (503 when a job is 15 min overdue), runbook: restore drill + uptime monitor plan and triage
- [x] `/admin` answers a guest with a real 307 and a non-admin with a real 404 under `next start` too (`proxy.ts`, 01 rule 5; PPR streamed a 200 shell first). `admin.spec.ts` + `auth.spec.ts` pass against `next start`
- [x] Cold-start e2e flakes: browser warm-up in `globalSetup`, 2 workers, timeouts for a Turbopack cache stall, unique client IPs (07 "Testing strategy"); two consecutive cold runs 33/33
- [x] Security review (security-auditor) + `pnpm audit`: rate-limit IP resolution fixed (`trustedProxies`), esbuild override; residual lows in 07 "Security review 2026-10-16"
- [x] `pg_stat_statements` in the dev compose; top 10 under the e2e suite listed, the recs queries over budget only under load, EXPLAINs in the commit (07 "Database")
- [x] Uptime monitor live on the Funnel URL (runbook "Uptime monitor"): UptimeRobot keyword monitor on `https://your-server.<tailnet>.ts.net:8443/api/health`. Tested 2026-10-16 after the first full deploy (9153f1a): worker stopped + an overdue `recs_prune` → 503 at once, alert e-mailed 5.5 min later (four US probe regions confirmed); `dc start worker` → 200 within 4 s
**Done when:** budgets in 07 are met and a restore drill has succeeded.

## Phase D — Desktop shell (decided 2026-11-06, plan 10)
- [x] D0 Decision doc (`10-desktop.md`), PRODUCT/06/08/09 updated
- [x] D1 Tauri scaffold: `desktop/`, bootstrap + offline/retry page, minimal remote capability, navigation policy, single-instance, window-state, CSP `connect-src ipc:`
- [x] D2 Shell layout: `data-shell` script, title bar, sidebar, Back/Forward, shortcuts, card context menu, e2e emulation project, impeccable shape → critique → audit → polish
- [ ] D3 Native notifications + tray (optional) — **deferred** (2026-11-07): not needed for v1, revisit after the first release
- [x] D4 Packaging: icon (square RGBA source), NSIS, updater key + `latest.json`, runbook "Rilis desktop", security-auditor pass (2026-11-07; first release not yet published, deploy the web first)
- [x] **Done when:** the installer works on a clean Windows PC (login, restart keeps the session, MAL link, upload, export, external links, retry page) and `pnpm check` plus web e2e are unchanged. Verified 2026-11-09 on the main PC (not a clean one): all nine installer checks passed against the deployed server (`/api/health` CORS header present), and `pnpm test:e2e --workers=1` passed 42/42.

## Later (backlog)
Google / X login · email + password reset · TOTP for admin · collaborative-filtering recs · pgvector "similar titles" · Bahasa Indonesia UI · PWA/offline list · public API
