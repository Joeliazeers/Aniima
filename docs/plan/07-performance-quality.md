# 07 — Performance & Code Quality

## Performance budgets (CI-checked where possible)

| Metric | Budget | How checked |
|---|---|---|
| LCP (landing, detail, browse) | < 2.0 s on a mid phone over 4G | Lighthouse mobile on `next start`, "mid phone over 4G" = 4× CPU, 9 Mbps, 170 ms RTT (DevTools Fast 4G); median of 3 runs. See Measured below |
| CLS | < 0.05 | Lighthouse (same runs) |
| INP | < 200 ms | Manual (a navigation run can't measure INP); TBT from the same runs is the proxy |
| Client JS per route (gz) | **App code** < 120 KB (landing < 60 KB) **and** landing total < 170 KB | The `<script src>` chunks in the route's HTML, gzip, without the `noModule` polyfill and without prefetches. App code = every chunk not in `.next/build-manifest.json` `rootMainFiles` (the React + Next runtime, ~128 KB); it still counts Next's per-route client modules (`next/link` ~10 KB), so it is conservative. The total cap catches runtime growth (a Next/React upgrade). Decided 2026-10-16 |
| Server action p95 (list update) | < 80 ms | server timing log |
| `/discover` generate p95 | < 300 ms per section | integration perf test |
| Browse/search query p95 | < 50 ms DB time | `EXPLAIN ANALYZE` + pg_stat_statements |
| Profile stats | < 40 ms DB time for a 2k-entry list | integration perf test |

### Measured 2026-10-16 (Phase 8, dev PC, `next start`, dev catalog)

Lighthouse 13.5 mobile, 4× CPU / 9 Mbps / 170 ms, median of 3. Signed-in pages as `demo_watcher` (`/admin` as the admin). JS from the route's HTML as defined above.

| Page | LCP | CLS | TBT | Perf | A11y | BP | JS app / total (gz) |
|---|---|---|---|---|---|---|---|
| `/` | **1.54 s** | 0 | 122 ms | 99 | 100 | 100 | **20.0 / 148.4 KB** |
| `/browse` | **1.97 s** | 0 | 193 ms | 96 | 100 | 100 | 31.5 / 159.9 KB |
| `/anime/[id]/[slug]` | **1.54 s** | 0 | 97 ms | 99 | 100 | 100 | 29.4 / 157.8 KB |
| `/list` | 1.55 s | 0 | 109 ms | 99 | 100 | 100 | 32.9 / 161.3 KB |
| `/discover` | 2.10 s | 0 | 186 ms | 96 | 100 | 100 | 34.3 / 162.7 KB |
| `/home` | 2.59 s | 0.021 | 190 ms | 94 | 100 | 100 | 29.6 / 158.0 KB |
| `/admin` | 1.37 s | 0 | 191 ms | 97 | 100 | 100 | 22.8 / 151.2 KB |

All budgets met (bold = budgeted). `/browse` has the least LCP headroom (its LCP is the first cover); `/home` and `/discover` have no LCP budget. Fixed on the way: `/home` widened the phone viewport to 892 px while its rows streamed (grid track without `minmax(0, 1fr)`; CLS 0.08–0.16), the header's nav fallback was narrower than the links (detail CLS), the detail skeleton let the footer into the first screen (CLS 0.27), and a missing favicon logged a 404 on every page (best practices 96). Lighthouse's default throttling (1.6 Mbps) puts `/browse` and the detail page at ~3.3 s; a slug-less detail URL redirects after streaming and shows CLS ~0.25 there (every in-app link carries the slug).

## Rendering & caching

- **Server Components by default.** `"use client"` only for interactive leaves (stepper, slider, chips, theme toggle, command palette). A whole page being a client component = code smell.
- **Catalog data** (detail, browse facets, landing trending): `use cache` / `cacheTag('media:<id>')`, `cacheTag('catalog')`. Invalidated by importer upserts that changed a hash and by admin edits.
- **User data**: never shared-cached. Per-request reads with React `cache()` for dedupe within a render. List mutations call `refresh()` (nothing user-specific is cached yet); `updateTag('profile:<uid>')` joins when Phase 5 caches the stats.
- Streaming: slow sections (stats, recs) are wrapped in `<Suspense>` with skeletons. The shell renders immediately.
- Images: `next/image` with `remotePatterns` for MAL/AniList CDNs, AVIF/WebP, correct `sizes`, `minimumCacheTTL` 30 days, `priority` only on the LCP image. `cover_color` as instant background placeholder.
- Fonts: `next/font` self-hosted, subset, `swap`.

## Database

- Connection pool: postgres.js, `max: 10` for web, `max: 5` for worker. Postgres `max_connections` 50 is plenty. No PgBouncer needed at this scale.
- **Keyset pagination** (`WHERE (updated_at, id) < ($1,$2) ORDER BY updated_at DESC, id DESC LIMIT 50`). No `OFFSET` on catalog or list.
- **No N+1**: load lists with a single join, or `json_agg` for nested data. Repos return complete view models.
- Enable `pg_stat_statements` on the server. Weekly glance at the top 10 by total time (query and setup: runbook "Top queries"; dev has it too).

**Measured 2026-10-16 (Phase 8, dev DB, the e2e suite as the workload, warm buffers):** top 10 by total time: recs `findCandidates` (2 calls, mean 358 ms), `findFeatures` anime/manga (483 / 241 ms), the franchise `WITH RECURSIVE` chain (57 ms), the admin dashboard's `media` count by kind/status (31 ms), four browse/search selects (4–19 ms mean, max 38 ms), profile stats (5 ms). Browse/search (< 50 ms) and profile (< 40 ms) are within budget. The recs queries exceeded the 300 ms section budget **only under the suite's load**: alone, the same statements take 14 / 22 / 6 ms (pg_stat_statements min), and `EXPLAIN (ANALYZE, BUFFERS)` with the e2e user's inputs gives `findCandidates` 13.0 ms (index scan `media_score_idx`, 4,746 hits, top-N sort of 4,613 rows) and `findFeatures` over 1,500 ids 19.5 ms (PK index scans, 15,037 hits). The inflation is host contention: `next dev`, Chromium and Postgres share the 7.9 GB WSL VM, which swaps (see Testing strategy). No query change; the plans are in the Phase 8 commit.

**pg-boss fetch rate on prod, 2026-10-17:** a one-off ~955k calls of the `WITH next AS (SELECT j.id FROM pgboss.job_common ...)` fetch after a worker restart did **not** reproduce. Reset `pg_stat_statements`, `dc restart worker`, sampled every 10 s for 5 min: 0 calls were visible for the sum-by-pattern probe (it matched nothing), and the top-by-calls list after 5 min showed the fetch at 1,801 calls ≈ 6/s, the normal rate (11 queues, 2 s poll). No config change. If it recurs, capture `pg_stat_activity` and the worker log during the burst before changing `src/worker`. Side finding: a restart while `catalog_enrich_mal` runs spends one of its `retryLimit: 3` retries, so repeated deploys during the backfill can exhaust it.
- Server tuning for the G15 (adjust to actual RAM): `shared_buffers = 25% RAM`, `effective_cache_size = 50–60% RAM`, `work_mem = 16MB`, `random_page_cost = 1.1` (SSD).
- Importer writes are batched and hash-gated (see 03), so they barely compete with user traffic. Heavy jobs are scheduled for 03:00 WIB.

## Code-smell guardrails

| Smell | Guardrail |
|---|---|
| Fat route handlers / server actions | Layering rules in 01. ESLint `no-restricted-imports`: `@/server/db/*` only in `repo.ts` (and `server/db/`), no repo imports in `app/`. Review checklist item |
| Business rules in components | Rules live in `server/<domain>/service.ts` only |
| Duplicated mapping logic (MAL status, kind labels) | Single module each. Search before adding |
| Magic numbers (6h, 10, 7.0) | `config.ts` |
| `process.env` scattered | `lib/env.ts` only (ESLint `no-restricted-properties`) |
| `any`, non-null `!` abuse | `@typescript-eslint/no-explicit-any: error`, `no-non-null-assertion: warn` |
| Untyped external data | Zod `parse` at every provider boundary |
| God components (> ~200 lines) | Split by responsibility. Review checklist |
| Boolean-flag params (`fn(x, true, false)`) | Use options objects or separate functions |
| Dead code / unused deps | `knip` in CI |
| Swallowed errors | No empty `catch`. Errors are logged with context (pino) and surfaced to the user as typed results |
| Over-engineering | **ponytail** ladder: reuse → stdlib → platform → existing dep → minimal code. No new dependency without a one-line justification in the PR |
| Premature infra | No Redis, no microservices, no GraphQL server of our own |

## Security checklist

- Auth guard in every action/handler (not just `proxy.ts`).
- Zod-validate every action input. Ownership checks on every `list_entry` mutation (`WHERE user_id = $session.user`).
- MAL tokens encrypted at rest. OAuth `state` + `code_verifier` in httpOnly short-lived cookies.
- Synopsis HTML sanitized at import. React escaping elsewhere; no `dangerouslySetInnerHTML` except the sanitized synopsis.
- Security headers (`next.config.ts` `headers()`, every path; `tests/e2e/security-headers.spec.ts`): CSP, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Strict-Transport-Security: max-age=31536000` (no `includeSubDomains`/`preload`: the host is Tailscale's `ts.net` name, shared with Anime Breaker on :443), `frame-ancestors 'none'`. Images: `img-src 'self' data: blob:` (stricter than a CDN list: covers come through `/_next/image`, synopses allow only `<br><i><b>`). Scripts: `'self' 'unsafe-inline'` (+ `'unsafe-eval'` in `next dev`), no nonces: a nonce forces every page dynamic and is incompatible with PPR (`cacheComponents`); revisit with Next's SRI once it leaves experimental. `form-action` allows `https://myanimelist.net` (the no-JS MAL link is a form POST redirecting there).
- Admin actions are audit-logged.
- `pnpm audit` / Renovate-style dependency update cadence (monthly).
- Auth rate limits key on the client IP from `x-forwarded-for`, resolved right to left past `config.auth.trustedProxies` (loopback: Tailscale serve and docker-proxy). After a deploy, `docker compose logs web | grep "could not determine a client IP"` must stay empty.

### Security review 2026-10-16 (Phase 8, security-auditor, dev only)

Every server action and route handler: Zod parse → `requireUser()` / `requireAdmin()` → one service call (admin ones pinned by `tests/unit/admin-actions.test.ts`). Checked and sound: list mutations and adds scoped by `user_id` and `visibleTo(userId)` (no IDOR on another user's private custom title); catalog reads (detail, browse, search, relations, recs) filter `visibility = 'public'`; private profiles 404; MAL callback checks session, then `state` against the httpOnly cookie, then PKCE; synopsis HTML escaped then allow-listed (`<br> <i> <b>` exact forms), admin edits included; MAL XML parsed by hand (no entity expansion), gzip capped at the upload limit; `sql.raw` only on constants; no secrets in logs; admin can't disable or reset themselves; images run as `node`, web bound to 127.0.0.1.

| Finding | Severity | Status |
|---|---|---|
| Better Auth trusted only a single-value `x-forwarded-for`; with no `trustedProxies`, a proxy that appends to a client-sent header leaves no IP, so in production every client shares one bucket per path (anyone can block all sign-ins at 5/min, all sign-ups at 3/h) | Medium | Fixed: `advanced.ipAddress.trustedProxies`, integration test in `tests/integration/auth.test.ts`. Verified on the first deploy (2026-10-16, from a public IP through the Funnel): web receives one `X-Forwarded-For: <client's public IP>` (+ `Tailscale-Funnel-Request: ?1`); a client-sent `X-Forwarded-For` is replaced, not appended; the 6th sign-in within a minute got 429; no "could not determine a client IP" in the web log. No config change needed |
| `pnpm audit`: esbuild ≤ 0.24 (GHSA-67mh-4wv8-2f99) under drizzle-kit's `@esbuild-kit` loader, dev only | Moderate | Fixed: pnpm override to 0.25.12 (`pnpm-workspace.yaml`); `drizzle-kit generate` still runs |
| `pnpm audit`: braces ≤ 3.0.3 (GHSA-vfj7-8cjw-p6xm) under eslint-config-next, dev only, globs our own config; no patched version | High (dev only) | Accepted until a patch ships; `pnpm audit --prod` is clean |
| `/api/search` is public with no rate limit (one trigram query per request) | Low | Open: add a per-IP limit if the logs show abuse |
| Server actions accept a 20 MB body (the MAL XML upload) before `requireUser()` runs | Low | Open: move the upload to a route handler with its own limit if memory becomes a problem |
| No `Strict-Transport-Security` header (Funnel serves HTTPS only) | Low | Fixed: `max-age=31536000` on every path once the URL was final (`https://your-server.<tailnet>.ts.net:8443`); e2e `security-headers.spec.ts` |

### Security review 2026-10-21

| Finding | Severity | Status |
|---|---|---|
| MAL import had no size bounds: an XML export of any entry count rode in `user_job.params`, and every missing title became a rate-limited MAL fetch, so one upload could hold the worker's MAL budget for hours | Medium | Fixed: `config.mal.importMaxEntries` (`startImport` refuses with `too_large`), `config.mal.importMaxMissingFetch` (the rest are reported as "Not in the catalog yet" for the catalog crons to pick up); test in `tests/integration/mal-import.test.ts` |
| `images.remotePatterns` allowed all of `raw.githubusercontent.com`, so `/_next/image` would fetch and cache any GitHub repo's files | Medium | Fixed: per-host `pathname` in `config.images.remotePatterns` (`/manami-project/anime-offline-database/**`); the admin form's cover check (`allowedImageUrl`) reads the same list; test in `tests/unit/admin-media-input.test.ts` |
| `/update-user` checked only `username`; any other field Better Auth accepts (`image`, an unbounded or blank `name`) went through | Medium | Fixed: the body is replaced by `updateUserSchema` (strict: `username`, `name` trimmed, non-empty, ≤ `displayNameMaxLength`); tests in `tests/integration/auth.test.ts` |
| A disabled user could still sign in and get a session (guards refused it on use, but the session row and cookie were created) | Low | Fixed: `databaseHooks.session.create.before` returns `false` when `disabled_at` is set; test in `tests/integration/auth.test.ts` |
| `pnpm audit`: vite 8.3.1 advisory, dev only | Moderate (dev only) | Fixed: vite 8.3.3; `pnpm audit` lists only braces (accepted above) |

## Testing strategy

| Layer | Tool | Must cover |
|---|---|---|
| Unit | Vitest | status/progress rules, MAL status map, provider `normalize()` (fixture files), rec scorer, bayes formula, season-from-date |
| Integration | Vitest + real Postgres (the dev server's `animangalist_test`, schema via migrations) | repos, cooldown race, import upsert idempotency (run twice → no changes), MAL import merge policy |
| E2E | @playwright/test | register → login → add title → +1 episode → auto-complete + undo; generate recs → cooldown shown; MAL import with mocked MAL; admin quick-add; theme toggle persists |
| Agent exploration | playwright-cli | Ad-hoc checks and screenshots during development (not a substitute for the e2e suite) |

E2E runs on `next dev` (Playwright's `webServer`, reused when one is up). Measured 2026-10-16 on the dev PC (WSL, 7.9 GB): a cold `next dev` peaks near 5 GB, so at 8 workers the box swapped, the first test of every worker timed out on cold compiles and `list.spec` took 30–56 s. Now: `tests/e2e/global-setup.ts` loads every route in a browser first (guest pages as a guest, the rest as the admin), 2 workers, 90 s per test and 40 s per `expect` (Turbopack snapshots its cache under memory pressure and stalls every request for 15–35 s; turning the cache off was slower). Sign-ups use `freshClientIp()` (10.0.0.0/8): a /24 pool hit the 3-per-hour limit after a few runs. Two consecutive cold runs (`rm -rf .next`): 33/33 each, 74–75 s, `list.spec` 7–8 s.

CI (Forgejo Actions on the server, or locally via `pnpm check`): `typecheck → lint → knip → unit → integration → build without .env (`scripts/build-without-env.sh`) → e2e (smoke)`.
