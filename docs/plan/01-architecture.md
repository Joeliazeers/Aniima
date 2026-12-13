# 01 — Architecture

## Stack (pin exact versions in `package.json`; no `^` for framework deps)

| Concern | Choice | Why this, not X |
|---|---|---|
| Runtime | Node.js 24 LTS | Current LTS; same on dev PC (Windows) and server |
| Framework | **Next.js 16** App Router, RSC, Server Actions, `output: "standalone"` | Server-rendered reads = little client JS; standalone = small Docker image. `use cache` needs `cacheComponents: true` in `next.config.ts`; turn it on with the first cached catalog read (Phase 1) |
| Language | TypeScript `strict` + `noUncheckedIndexedAccess` | |
| DB | **PostgreSQL 18** | `pg_trgm` for fuzzy search, arrays + GIN for genre filters, one service to run |
| ORM | **Drizzle ORM** + drizzle-kit migrations | SQL-shaped, no runtime engine, typed |
| Auth | **Better Auth** + `username` plugin | Username/password now; Google & X are `socialProviders` config later. DB-backed sessions |
| Jobs | **pg-boss** (Postgres queue + cron) | Retries, cron and singleton jobs without Redis |
| Validation | Zod (forms, env, **external API responses**) | Never trust provider payloads |
| UI | Tailwind CSS v4 + Radix primitives (shadcn/ui as a *starting point*, restyled via tokens) | Accessible primitives; design comes from DESIGN.md, not shadcn defaults |
| Theme | `next-themes` (class strategy, `system` default) | No flash of wrong theme |
| Tests | Vitest (unit/integration), @playwright/test (e2e) | |
| Lint | ESLint (typescript-eslint strict), Prettier, **knip** (dead code/deps) | |
| Package manager | pnpm | |

## Process topology

```mermaid
flowchart LR
  U[Browser] -->|HTTPS via Tailscale Funnel| W[web: Next.js]
  W -->|Drizzle / postgres.js| DB[(PostgreSQL 18)]
  WK[worker: pg-boss] --> DB
  W -- enqueue job --> DB
  WK -->|rate-limited| AL[AniList GraphQL]
  WK -->|rate-limited| MAL[MAL API v2]
  WK -->|one-time seed| OFF[anime-offline-database release]
```

- `web` never calls external providers in a user request, with one exception: the MAL OAuth callback. Anything slow goes to the queue, and the user sees progress.
- `worker` owns every outbound provider call, behind **per-provider rate limiters** (token bucket; on a 429, an in-memory cooldown until `Retry-After` / `X-RateLimit-Reset`, shared by every caller of that provider).

## Repo layout (single package, two entrypoints — keep it flat)

```
.
├── CLAUDE.md
├── DESIGN.md                     # design tokens/rules (seeded from awesome-design-md, owned by impeccable)
├── PRODUCT.md                    # written by /impeccable init
├── docs/plan/*.md
├── drizzle/                      # generated SQL migrations (committed)
├── docker/
│   ├── Dockerfile                # multi-stage; targets: web, worker
│   └── compose.yaml              # prod stack (web, worker, db, backup)
├── compose.dev.yaml              # dev: postgres only
├── scripts/                      # seed-admin.ts, catalog-snapshot.sh, deploy.sh
├── src/
│   ├── app/                      # Next.js routes (thin!)
│   │   ├── (marketing)/page.tsx  # landing
│   │   ├── (auth)/login, register
│   │   ├── (app)/home, browse, list, discover, settings, u/[username]
│   │   ├── (app)/anime/[id]/[[...slug]], manga/[id]/[[...slug]]
│   │   ├── admin/...
│   │   └── api/auth/[...all], api/mal/callback
│   ├── components/
│   │   ├── ui/                   # primitives (button, sheet, slider, chip…)
│   │   └── media/                # MediaCard, MediaRow, ProgressStepper, StatusSelect…
│   ├── server/
│   │   ├── db/                   # client.ts, schema/*.ts (one file per aggregate)
│   │   ├── auth/                 # better-auth config, requireUser(), requireAdmin()
│   │   ├── catalog/              # service.ts (identity resolution, hash-gated upsert; later search/detail/browse), repo.ts
│   │   ├── list/                 # service.ts (progress/status rules), repo.ts
│   │   ├── profile/              # stats queries
│   │   ├── recs/                 # profile-builder.ts, candidates.ts, scorer.ts, cooldown.ts, service.ts
│   │   ├── mal/                  # oauth.ts, client.ts, import.ts, sync.ts, status-map.ts
│   │   ├── admin/                # media CRUD, audit log
│   │   └── providers/            # types.ts (NormalizedMedia, ProviderAdapter), sanitize.ts (synopsis HTML)
│   │                             # anilist/, mal/, offline-db/ → schema.ts (Zod) + normalize.ts (pure)
│   ├── worker/
│   │   ├── index.ts              # pg-boss bootstrap, schedules
│   │   └── jobs/*.ts             # one handler per job, thin → calls server/* services
│   ├── lib/                      # env.ts (zod), crypto.ts, rate-limiter.ts, time.ts
│   └── config.ts                 # ALL tunables (cooldown hours, page sizes, weights)
└── tests/ (unit/, integration/, e2e/)
```

## Layering rules (enforced in review; imports enforced by ESLint `no-restricted-imports`)

```
app/ (routes, server actions)  →  server/<domain>/service.ts  →  server/<domain>/repo.ts  →  db
                                                     ↘ providers/* (worker only)
```

1. **Routes and server actions are thin**: parse input (Zod) → call auth guard → call one service → return/revalidate. No SQL, no business rules.
2. **Services own rules** (e.g. "completed ⇒ progress = total"). Pure functions where possible → unit-testable without a DB.
3. **Repos own SQL.** Only repos import Drizzle tables. Return plain typed objects, never Drizzle query builders.
4. **Providers normalize** to one `NormalizedMedia` type. Nothing outside `providers/` knows the AniList or MAL payload shapes.
5. **Every server action and route handler calls `requireUser()` / `requireAdmin()` itself.** `proxy.ts` (Next 16's renamed middleware) is only for cheap redirects and status codes: `/` → `/home` from the cookie, and on `/admin/*` one session lookup so a guest gets a real 307 and a non-admin a real 404 (under `next start`, `cacheComponents` streams a prerendered shell before a page's `notFound()` can set the status; decided 2026-10-16). It is **not** a security boundary (see CVE-2025-29927, the middleware-bypass bug). The one exception is `GET /api/health`, which is public for the uptime monitor and returns only `{status}`.
6. **One env module** (`lib/env.ts`, Zod). `env()` parses on first call, not at import, so `next build` runs without secrets. `instrumentation.ts` and the worker call it at boot, so a bad env still fails at start-up. `process.env` anywhere else = lint error (`no-restricted-properties`). Add a variable to the schema in the phase whose code reads it.
7. **One status-mapping module** (`mal/status-map.ts`). MAL↔local mapping must not be duplicated.
8. **Tunables live in `config.ts`** (cooldown = 6h, batch size = 10, default min score = 7). No magic numbers.

## Environment variables

```
DATABASE_URL=postgres://app:app@localhost:5432/animangalist   # dev; prod: built by docker/compose.yaml from POSTGRES_*
POSTGRES_USER=app / POSTGRES_PASSWORD=<hex> / POSTGRES_DB=animangalist   # prod db container
PG_DATA_DIR=/srv/animangalist/pg  BACKUP_DIR=/srv/backups/animangalist  ALLOW_SINGLE_DISK=1  BACKUP_UID/BACKUP_GID   # prod disks (08)
BETTER_AUTH_SECRET=<32+ random bytes>
BETTER_AUTH_URL=https://<host>.ts.net
ADMIN_USERNAME=admin
ADMIN_PASSWORD=<generated, 20+ chars>     # used only by scripts/seed-admin.ts
MAL_CLIENT_ID=...
MAL_CLIENT_SECRET=...
MAL_REDIRECT_URI=https://<host>.ts.net/api/mal/callback
TOKEN_ENCRYPTION_KEY=<32 bytes base64>     # AES-256-GCM for MAL tokens at rest
ANILIST_RPM=25                             # stay under the current degraded 30/min cap
```
`NODE_ENV` is **not** set in `.env`: Next sets it in dev and the images set `production`, and an `env_file` value would override the image.

`.env` never committed. `.env.example` is committed with placeholders.
