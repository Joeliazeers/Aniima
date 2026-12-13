# aniima — Project Plan (index)

> Working name. A self-hosted anime + manga tracker with its own catalog, MAL import/sync, and a 4-section recommendation engine.

## Read in this order

| # | File | What it decides |
|---|------|-----------------|
| 01 | [01-architecture.md](01-architecture.md) | Stack, repo layout, layering rules, env |
| 02 | [02-database.md](02-database.md) | Full Postgres schema, enums, indexes, constraints |
| 03 | [03-data-ingestion.md](03-data-ingestion.md) | Catalog sources (AniList, MAL, offline DB; AniDB via offline DB), import pipeline, schedules, MAL user import/sync |
| 04 | [04-features.md](04-features.md) | Auth, admin account, user list rules, profile & stats, landing, theme |
| 05 | [05-recommendations.md](05-recommendations.md) | 4 sections, algorithm, preferences, 6h cooldown |
| 06 | [06-ui-ux.md](06-ui-ux.md) | Routes, navigation, page layouts, design system |
| 07 | [07-performance-quality.md](07-performance-quality.md) | Perf budgets, caching, code-smell guardrails, testing |
| 09 | [09-roadmap.md](09-roadmap.md) | Phases, tasks, acceptance criteria |
| 10 | [10-desktop.md](10-desktop.md) | Windows desktop shell (Tauri remote shell), layout, capabilities, release |

## One-paragraph summary

Next.js 16 (App Router, RSC + Server Actions) + TypeScript + PostgreSQL 18 + Drizzle, with a separate **worker** process (pg-boss, which runs its job queue inside Postgres, so no Redis) for imports, MAL sync and scheduled refreshes. The catalog is **ours**: it's bulk-seeded from AniList (anime + manga, includes MAL IDs), enriched with official MAL API data (MAL score, MAL IDs), and given extra anime cross-IDs and titles from the offline DB (which includes AniDB's). Everything lives in Postgres on the home server. Users sign up with username + password via Better Auth (Google/X later = config change, not a rewrite). Recommendations are content-based and explainable (genre/tag/studio affinity + quality + diversity). They're generated on demand, persisted, and rate-limited to **one generate per section per 6 hours**, enforced atomically in the DB.

## Locked decisions (change = update the doc first)

- **One deployable repo, two processes**: `web` (Next.js) and `worker` (same codebase, different entrypoint).
- **Postgres is the only stateful service.** No Redis/Valkey until a measured need exists.
- **Catalog identity = our `media.id`**. External IDs live in `media_external_id` (MAL anime and MAL manga IDs are separate namespaces).
- **Importers run on the server only.** The dev PC uses a local DB restored from a catalog snapshot.
- **Rating shown to users = MAL mean** (fallback: AniList average / 10). IMDb is **not** in v1; reason in 03.
- **Recommendation sections (4)**: New Anime ★, New Manga ★, Rewatch Anime, Reread Manga. ★ = has a highlighted hero pick.

## Open decisions (defaults applied — override if you disagree)

| Decision | Default chosen | Why |
|---|---|---|
| Add a `paused` (MAL "On-Hold") status? | **Yes** | Without it MAL import/sync loses data. UI can tuck it under "More". |
| Light novels / novels count as "manga"? | **Yes, filterable** | MAL classifies them as manga; a format filter handles it. |
| NSFW (Rx/hentai) in catalog & recs | **Stored, hidden by default** | Per-user opt-in toggle. |
| Does changing rec preferences reset the cooldown? | **No** | Otherwise the cooldown is trivially bypassed. Admin can reset. |
| Password reset without email | **Admin-assisted** | No email in v1; add email/OAuth later. |
| Age on profile | Birthdate stored, **age shown only if user opts in** | Privacy. |
