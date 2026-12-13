# 03 — Data Ingestion (catalog + MAL user data)

## Source matrix (verified Oct 2026 — re-check before Phase 1)

| Source | Covers | Access | Limits | Role in this project |
|---|---|---|---|---|
| **AniList GraphQL** | Anime **and** manga; genres, tags, studios, staff, relations, status, episodes/chapters, averageScore, popularity, cover + dominant color, **`idMal`** | Public, no key for reads | 90 req/min normally, **currently degraded to 30 req/min** (`X-RateLimit-Limit: 30`, checked 2026-10-13). 50 items per page. **Paging stops at 5,000 entries** (`Page depth exceeds maximum`) and there is no `id_greater`, so bulk reads go by `id_in` batches. Adult titles come back without an `isAdult` filter (both checked 2026-10-13) | **Primary bulk source** for both kinds |
| **MAL API v2** (official) | Anime + manga detail, MAL mean score, rankings, seasonal, **user lists** | `X-MAL-CLIENT-ID` for public data; OAuth2 (PKCE, **`plain` method only**) for user writes | Undocumented. Throttle ~1 req/s, back off on 403/429 | MAL score enrichment, seasonal/upcoming, **user import + sync** |
| **anime-offline-database** (manami) | ~41.5k anime with cross-IDs (MAL, AniDB, AniList, Kitsu…), synonyms (incl. AniDB's titles), score, tags, studios | GitHub *release* asset `anime-offline-database.jsonl.zst` (last release `2026-27`, ~6 MB; line 1 is a licence header) | n/a | **One-time seed** for anime cross-IDs. The repo was **archived on 2026-07-04**, so treat it as frozen. ODbL licence → attribute it. Its score, tags, relations and studios/producers are not imported: no score column, no tag ranks, no relation types, and lowercased org names (`madhouse inc.`) that never match AniList's |
| **AniDB** | Anime only (no manga) | Daily `anime-titles.dat.gz` dump; the HTTP API needs a registered client | The dump may be fetched **once per day max**. The HTTP API is strict (~1 req / 2 s, bans for abuse) | **Not fetched in v1.** Since 2026-10-13 the dump URL answers with a Cloudflare JS challenge, so no unattended fetch works. AniDB IDs and AniDB titles arrive through offline-DB, and the dump could only have enriched media linked by offline-DB's (frozen) cross-IDs anyway |
| Jikan v4 (unofficial MAL scraper) | MAL mirror | Public | ~3 req/s, 60/min (verify) | **Fallback only** (e.g. a MAL field the official API lacks). Don't build on it |
| IMDb | Few anime, unreliable mapping | Non-commercial datasets | — | **Not in v1.** Anime→IMDb ID mapping is poor and the dataset licence is personal/non-commercial only. Revisit via Wikidata mappings if ever needed |

> ⚠️ Read each provider's API terms before mirroring at scale. This is a personal/non-commercial project. Show source attribution on the landing page and in Settings ("Data: AniList, MyAnimeList, AniDB, manami-project").

## Normalization contract

Every provider adapter exports:
```ts
interface ProviderAdapter<Raw> {
  provider: Provider;
  parse(raw: unknown): Raw;                 // Zod — rejects malformed payloads
  normalize(raw: Raw): NormalizedMedia;     // pure, unit-tested with fixtures
}
```
`NormalizedMedia` holds our fields plus `externalIds: {provider, kind, id}[]` plus genres/tags/orgs/relations by **name or external ID**. The upsert service resolves names to our IDs. The adapter returns only the fields its provider actually has: an offline-DB record, for example, carries cross-IDs and a handful of fields, no synopsis or genres. The service hashes the normalized record (stable JSON → SHA-256), so adapters stay pure.

**Synopsis sanitizing** (in `normalize()`, before anything is stored):
1. Decode entities.
2. **Escape everything.**
3. Restore only the exact tokens `<br>`, `<br/>`, `<br />`, `<i>`, `</i>`, `<b>` and `</b>`. No attributes, so nothing else can survive as markup.
4. Drop closing tags that have no opener, and auto-close tags left open at the end.

MAL's plain-text synopsis is escaped and gets `\n` → `<br>`. Unit tests include XSS payloads (`<script>`, `<img onerror>`, `<i onclick>`, `javascript:` links, entity-encoded tags). This is the only HTML ever rendered with `dangerouslySetInnerHTML`.

## Identity resolution (merging the same title from several sources)

**MyAnimeList first (2026-12-02, design `docs/superpowers/specs/2026-12-02-mal-first-catalog-design.md`).** The owner tracks on MAL, and AniList splits some shows finer than MAL (Steel Ball Run: MAL 61469 is one airing entry; AniList has "1st STAGE" 190327 and "2nd & 3rd STAGE" 210482, both naming MAL 61469). So the **MAL ID anchors identity**: one catalog title per MAL entry. `resolveBatch` (`catalog/service.ts`, pure):

1. Look up every external ID in the batch in `media_external_id` in one query (`findIdentities`, which also returns each media's `format` and `start_year` for the guard in 5). `offline_db` slot rows are never used for this (see 02).
2. All of a record's IDs point to the same media → update it, adding any IDs it didn't have yet. None found → insert a new `media` row with all known external IDs.
3. **An AniList record reaching a title through its MAL ID attaches to it, even beside the title's other AniList IDs** (a title may hold several AniList IDs; slots are sets). MAL IDs still never meet on one title through a record: a second MAL ID is a conflict.
4. A record's IDs point to **two different media**: a **conflict**, skipped, `import_run.notes.conflicts`, Admin → Duplicates, pino `warn`. **Never auto-merge silently.** Exception: when the record's *own* ID already has a row, that row is the target and the other media's IDs are left alone (nothing moves, nothing merges). If it is an AniList record naming another title's MAL ID, that pair is a **split**: listed in `notes.conflicts` with `keepId` = the MAL title, the suggested keeper in Admin → Duplicates, where the admin merges it (row 13085 → 27810 for Steel Ball Run). Splits are found by every AniList refresh (resolution runs whether or not a record changed); after migration `0022_anilist_reresolve` made every AniList ID due, one `catalog_refresh_finished` from Admin → Jobs finds them all at once. Admin → Duplicates scans the last `duplicateGroupsScanned` (200) **runs** with conflicts, not entries, so repeated daily conflicts can't push a split out; "MyAnimeList disagrees" lists only titles whose MAL row still has no hash. A new AniList entry whose MAL ID names a title it **disagrees** with (the guard in 5) gets its own title and is listed as a split, so a wrong `idMal` never folds two shows; when the AniList row holds a MAL ID of its own the pair is listed with no suggested keeper (two MAL entries).
5. **Takeover guard.** A MAL record that would *first* take over a title another provider has its own record for must agree with it: same format family (`config.catalog.formatFamilies`: TV ≈ TV short ≈ ONA, OVA ≈ special, the print formats, the novels) and a start year within `takeoverYearTolerance` (1); an unknown side passes. Otherwise it is **demoted**: it only fills NULLs, stores no hash (so MAL never counts as owner there), and is listed in `notes.malMismatches` → Admin → Duplicates "MyAnimeList disagrees". That list is the pre-rollout report: nothing is taken over before its check.
6. Two new records for one *new* title in one batch: the second is a conflict (one id allocation per title) and attaches on a later run.

## Field ownership (several providers, one row)

Provider rank: **MAL > AniList > offline-DB** (`OWNER_RANK`). `roleOf(plan)` decides how a record writes:
- **Owner**: the best-ranked provider with its own record (a hash). A demoted MAL record never is; with several MAL IDs only the **lowest** one's record (Steel Ball Run's 27811 holds MAL 63825 and the dead 64547). The owner writes the main fields (titles, format, status, counts, dates, season, synopsis, cover, NSFW) and replaces studios/authors and relations.
- **Tag source**: the **lowest-ID AniList record** on the title, else the owner when the title has no AniList ID. It writes **tags, genres** and AniList's exclusive fields: `scoreAnilist`, `streamingLinks`, `popularity`, `bannerUrl`, `coverColor` (`EXCLUSIVE.anilist`). A MAL owner never overwrites those on a title with an AniList ID (MAL member counts are another scale; MAL's genre list mixes themes, which would move recommendations).
- **Everyone else** fills only NULLs, plus its own exclusive fields (`scoreMal`, `malVideos` for MAL), synonyms merged in, cross-IDs added.
- **MAL's NULL is final** when MAL owns the title: `episodes`, `chapters`, `volumes`, `status`, `endDate`, `season`, `seasonYear` (`MAL_FINAL`). AniList's daily refresh would otherwise put Steel Ball Run's "1 episode, finished" back. Descriptive fields (English/native titles, synopsis, cover, start date) are still filled by AniList when MAL leaves them empty.
- Plans for one title in one batch (several AniList IDs) merge in turn, each onto the previous result. With several AniList IDs and AniList as owner (no MAL record yet, or a demoted one), only the lowest AniList ID's record owns.
- A MAL owner's NULL outside `MAL_FINAL` keeps the existing value, so AniList's English title or synopsis isn't wiped by each MAL refresh. MAL season lists carry no relations, so their records leave `relations` out instead of replacing a title's relations with nothing.
- **Rollout:** migration `0021_mal_reapply` cleared every MAL row's `source_hash` and `fetched_at`, so MAL counts as owner only after its record re-applies through the guard, and `catalog_enrich_mal` re-fetches all ~100k MAL IDs as a backfill (~6 nights).
- Titles MAL doesn't have (AniList-only: ~1.8k anime, ~70k manga, mostly manhwa/manhua) stay AniList-owned, unchanged.

## Upsert strategy (performance)

- Batches of 500 records in one transaction. When Postgres rejects a value (SQLSTATE class 22, 23 or 54, e.g. 22008 for a date out of range), the batch is retried one record per transaction: the bad record counts as `failed`, is listed in `import_run.notes.failedRecords` with its error, and the job goes on. Any other error, or a batch whose every record is rejected (systemic, not a bad record), still fails the job. Each transaction first takes `pg_advisory_xact_lock(hashtext('catalog_upsert'))`: jobs overlap (the 23:00–06:00 MAL enrich spans the 03:30 refresh), and two transactions that both see a title as new would each insert a `media` row, leaving one without its IDs (integration-tested).
- `media` has no natural key to `ON CONFLICT` on, so **the hash check happens on `media_external_id`**:
  `INSERT … ON CONFLICT (provider, kind, external_id) DO UPDATE SET source_hash = excluded.source_hash WHERE media_external_id.source_hash IS DISTINCT FROM excluded.source_hash RETURNING media_id`.
  That returns exactly the changed records. Only those `media` rows get updated (one `UPDATE … FROM jsonb_populate_recordset(…)`, imported columns only, and only rows whose merged values actually differ). New media get IDs from the identity sequence up front (`nextval`, then `OVERRIDING SYSTEM VALUE`, so the ID ↔ record mapping never depends on `RETURNING` order) and go in one insert. Unchanged records cost one index probe, and they never bump `updated_at`, which also keeps cache invalidation precise.
- Child tables (`media_tag`, `media_org`, `media_person`, relations): delete+insert per media, **only when that media's hash changed and the record comes from its owner**. Relations are written only when the target media exists (02).
- After a seed or full refresh: `ANALYZE media;` and recompute `score_bayes`:
  `bayes = (v/(v+m))·R + (m/(v+m))·C`. Here R = score_display, v = popularity (vote proxy), m = the 70th-percentile popularity per kind, C = the mean score per kind.

### Cache invalidation after an upsert (decision, Phase 1C)

The worker is a separate Node process: `revalidateTag` only reaches the Next server that runs it, so the importer **does not call it**. Catalog reads (`/browse`, the palette, the detail pages) expire by `cacheLife('hours')` instead, so an imported change shows within the hour. Tags `media:<id>` and `catalog` exist for the **admin panel's** edits (Phase 7), which run inside Next and expire them directly (Phase 7: `updateTag` in the server action, Next 16's read-your-writes form, so the next `/browse` request already has the change; `revalidateTag(tag, 'max')` would serve the stale page once). If an hour ever proves too slow for imports, the fix is a token-guarded route handler on the web app that the worker POSTs the changed ids to (the hash-gated upsert already returns exactly the changed rows). Not built: no user has asked for it.

## Pipelines (pg-boss jobs, all on the server's worker)

| Job | Schedule | What it does |
|---|---|---|
| `catalog_seed_offline` | manual, once | Download the latest offline-DB release → upsert anime + cross-IDs |
| `catalog_seed_anilist` | manual, once (resumable) | Sweep AniList IDs 1…max with `Page(media: {id_in: [50 IDs]})`, both kinds per request (paging by `sort: ID` stops at 5,000 entries). The last swept ID is the cursor in `import_run.notes`; sending the job again resumes the newest unfinished run. ~218k IDs ≈ 4.4k requests ≈ 3 h at `ANILIST_RPM=25`. Run overnight |
| `catalog_enrich_mal` | **nightly 23:00 WIB until the backfill is done, then Saturdays 23:00** (one cron, gated in the job) | Per MAL ID: `GET /{anime,manga}/{id}` with the full field list → MAL adapter → upsert (MAL first: the owner of the facts on a title it agrees with, see Identity resolution). At most `config.catalog.malEnrichMaxPerRun` per run: 19k ≈ 7 h (23:00 → ~06:00), because MAL answers in ~1.3 s per title (measured 2026-10-13, 200 titles in 262 s), slower than the 1 req/s pacing. After the backfill, 4 Saturdays × 19k ≈ 76k titles per 28-day `malEnrichStaleDays` window: if more MAL IDs exist, the least popular ones wait longer than 28 days (popularity orders before age), so check the total after the seed. Backfill = MAL IDs never fetched (`media_external_id.fetched_at IS NULL`); after it, rows not fetched for `malEnrichStaleDays`. Order: `releasing`/`not_yet_released` first, then popularity desc, then oldest `fetched_at`. Progress is `fetched_at` itself, so a stopped run just continues next time. **Backfill done 2026-10-17:** all 101,578 MAL IDs fetched (`mal_left` 0), so the cron ran Saturdays only. **2026-12-02:** migration `0021_mal_reapply` reset `fetched_at`, so it runs nightly again until MAL has re-applied as owner everywhere (~6 nights) |
| `catalog_enrich_mal_videos` | **manual** (`send`), once after the PV feature shipped (2026-10-20); safe to re-run | MAL's PVs for every anime whose `media.mal_videos` is NULL (never asked): `GET /anime/{id}?fields=videos`, one light request per title through the MAL limiter (~1–1.3 s each, so ~35k anime ≈ 10–13 h; start in the evening), most popular first. Keeps the 2 oldest YouTube PVs (`config.catalog.maxVideos`); a title with none, or one MAL no longer has (404), gets `[]` and is not asked again. Progress is `mal_videos` itself, so a stopped run (deploy, crash) continues on its next `send`; 5 failures in a row stop the run for pg-boss to retry. Needed because the full-detail enrich only revisits a title every 28 days. It shares the MAL limiter with the nightly enrich: both slow down while they overlap |
| `catalog_refresh_releasing` | **daily 03:30 WIB** (after the 03:00 backup: one disk) | Re-fetch every media that is `releasing`, `not_yet_released` or `hiatus` **in our DB**: AniList `id_in` batches of 50, then MAL per ID for **every such anime with a MAL ID** (MAL owns the facts; ~1k a day ≈ 21 min, after AniList so MAL's facts land last) and for manga **without** an AniList ID (the ~9k airing manga with one wait for the 28-day MAL enrich: their "finished" can lag up to ~4 weeks; MAL leaves ongoing chapter counts empty, so progress isn't capped). Driven by our status, not AniList's filter, so a show that finishes airing is seen once more and flips to `finished` |
| `catalog_seasonal` | **Mondays 04:00 WIB** | MAL `/anime/season/{year}/{season}` for the current and next season, plus AniList `NOT_YET_RELEASED` → new upcoming titles |
| `catalog_refresh_finished` | **1st of the month 04:30 WIB** | Re-fetch `finished`/`cancelled` titles with an AniList ID (`id_in` batches) not fetched in the last `refreshFinishedStaleDays` (25), most popular first (scores drift). The stale filter also makes a stopped run resumable. MAL-only titles are covered by `catalog_enrich_mal` |
| `recompute_bayes` | end of every seed and refresh job; manual | `ANALYZE media` + one `UPDATE`. m and C are taken over the kind's scored media |
| `catalog_quick_add` | admin, on demand (Phase 7) | One title by AniList or MAL ID through the same limiter and adapters; the record goes to the admin's `user_job.report`, and the admin's Save imports it in web with `importBatch` (run `notes.job = admin_quick_add`), so its own ID gets the hash and `fetched_at` like any refresh. A per-user queue (no retries): a failure is shown, the admin fetches again |
| `recs_prune` | **daily 02:45 WIB** | Not an importer (Phase 6): deletes every user's `rec_batch` rows past the newest `config.recs.keepBatches` (5) per section, in one statement; `rec_item` cascades |

Outside pg-boss: the backup at 03:00 WIB and the catalog snapshot at 05:00 WIB (08).

Every queue uses pg-boss's `exclusive` policy (one job queued or active), `expireInSeconds` 24 h (pg-boss's maximum), a 60 s heartbeat (a killed worker's job is retried within a minute), and 3 retries with backoff. On SIGTERM a running job stops at its next page and fails into retry; its next attempt resumes from `import_run` / `fetched_at`. That failure spends one of the 3 retries, and **we keep it that way** (decided 2026-10-17): the only job long enough to be hit is the MAL backfill (a few nights, once), later runs are short, and the cron queues a fresh job every night. A fix would mean re-queueing outside pg-boss's retry accounting; not worth the code. During the backfill, deploy only between runs (a job at `retry_count` 3 fails for good on the next restart). Commands: `pnpm worker:run <job> [--limit N]` runs a job inline (refused without `--limit` outside production); `node dist/src/worker/cli.js send <job>` queues it for the running worker.

Rate limiting: one token-bucket limiter per provider in `lib/rate-limiter.ts`. It respects `Retry-After` / `X-RateLimit-Reset`. A 429 puts that provider into a cooldown **kept in memory** and shared by all its callers until the reset time. It isn't stored in the DB: a worker restart inside a cooldown window is rare, and the next 429 restores it. Retries use exponential backoff with jitter, max 5. What a request that still fails after that means depends on the answer:

- **Bad ID**: a 4xx other than 408/429 for one ID (a MAL 404, an AniList 400). The ID counts as `failed`, is listed in `import_run.notes.failedRecords` with the error, is marked fetched (the seed's cursor moves past it), and the job goes on. MAL's throttling 403 is retried by the limiter first; one that outlasts the retries counts as a bad ID.
- **Provider outage**: 429, 408, 5xx, a timeout, a network error or an unreadable body. The job fails and pg-boss retries it; the ID is not marked fetched, so the retry asks for it again.
- **`outageStreak` (20) IDs in a row failing with the same status** are an outage too, not bad IDs: the job fails and none of them is recorded or marked fetched. That's why bad IDs are only recorded once a later ID succeeds (or the job ends), and why the AniList seed never saves a cursor past an ID that is still unconfirmed.
- **An AniList `id_in` page that fails** (seed, `refresh_releasing`, `refresh_finished`) is asked again one ID per request, so the rules above apply per ID. `catalog_seasonal` reads lists, not IDs: a failed list page fails the job (its per-record problems are already isolated, see "Upsert strategy"). Each queue is `exclusive` (see Pipelines), so the same import never runs twice at once.

## MAL user integration

### Linking (OAuth2 + PKCE)
1. `/settings/connections` → "Link MyAnimeList".
2. Server makes `code_verifier` (43–128 chars) and stores it with `state` in an httpOnly, short-lived cookie. `code_challenge = code_verifier` (**MAL only supports `plain`**).
3. Redirect to `https://myanimelist.net/v1/oauth2/authorize?response_type=code&client_id…&code_challenge…&state…`.
4. `/api/mal/callback`: verify `state` → POST `/v1/oauth2/token` → encrypt and store tokens in `mal_link`.
5. Refresh on 401 `invalid_token` (refresh token ~1 month). If refresh fails, mark the link "needs re-auth" in the UI.
   Built (Phase 4): `server/mal/link.ts` refreshes `config.mal.tokenRefreshMarginSeconds` before expiry and once more on a 401, inside `withMalToken` (worker). The link cookie (`mal_link`, httpOnly, `path=/api/mal`, 10 min) holds state + verifier; the callback compares the state in constant time and deletes the cookie. Payload parsing lives in `providers/mal/oauth.ts`, the flow in `server/mal/`. Unlinking deletes the row (MAL has no revoke endpoint) after an inline confirm.
6. Use **separate MAL app registrations for dev and prod** (different redirect URIs).

### Import (MAL → local)
- Methods: (a) linked account → `/users/@me/animelist` and `/mangalist` with `fields=list_status,num_episodes,num_chapters&limit=1000&nsfw=true`, paginated; (b) **public username without linking** → same endpoints with the client ID, if the user's list is public; (c) **MAL XML export upload** as an offline fallback.
- MAL IDs missing from our catalog → enqueue `catalog_fetch_by_mal_id` first, then the import continues.
- Merge policy per entry: if no local entry exists, insert. If one exists, **newer `updated_at` wins** (MAL gives `list_status.updated_at`).
- Built (Phase 4), from `/settings/connections`: `startImport` (web) validates the source and records a queued `user_job`; the `mal_import` job (worker) runs it. Missing MAL IDs are fetched **inside the job** (`fetchMissingMal`, the same MAL limiter and bad-ID rules as `catalog_enrich_mal`) rather than through a separate queue; an ID MAL no longer has becomes a per-entry error and the job ends `partial`. The **XML export** has no per-entry time, so it only fills (inserts titles you don't have, keeps the rest; decided 2026-10-14). It's parsed on upload (`.xml` or `.xml.gz`, ≤ `config.mal.xmlMaxBytes`, no XML dependency: the format is flat). A partial MAL date (`2020-05`) or `0000-00-00` imports as none; score 0 = none; notes are cut at 2000 chars. Imported rows keep MAL's `updated_at` and get `mal_synced_at = now()` (XML: none). User-job queues use pg-boss's `standard` policy with no retries: the `user_job` index already allows one per user, and a failure is shown to the user rather than retried; at boot the worker marks any `running` user job failed (it can only be left by a dead worker).
- **AniList import (added 2026-10-20, Phase 8 follow-up):** `/settings/connections` first asks MyAnimeList or AniList (tabs). AniList imports by **public username** only (no OAuth; `MediaListCollection`, 500 entries per request, `score(format: POINT_10)` so scores arrive as 0–10 whatever the user's own format, custom-list duplicates collapsed). It reuses the same `startImport` / `runImport` and the `mal_import` job kind (renaming it would cost an enum migration; `user_job.params.source = "anilist"` tells them apart). Titles are matched by **AniList ID** (the catalog is seeded from AniList; a missing one goes through `fetchMissingAnilist`, `id_in` pages through the AniList limiter) and merged `newer_wins` on AniList's `updatedAt`. AniList statuses map one way in `server/mal/status-map.ts` (`REPEATING` → current + `is_repeating`). A missing user and a private list both answer 404; the body ("Private User") tells them apart. There is no sync back to AniList.
- Status map (in exactly one module, `mal/status-map.ts`):

| MAL | local |
|---|---|
| watching / reading | current |
| completed | completed |
| on_hold | paused |
| dropped | dropped |
| plan_to_watch / plan_to_read | planning |

### Sync button (local → MAL), on the profile page
1. Click → **dry-run diff** dialog: "12 to add, 30 to update, 3 conflicts (MAL is newer), 4 skipped (no MAL ID / custom entries)".
2. The user picks a conflict policy: *newer wins* (default) or *local always wins*.
3. Confirm → `mal_sync` job → `PATCH /anime/{id}/my_list_status` or `/manga/{id}/my_list_status` at ~1 req/s. Progress shows via `user_job` (polled every 2 s or streamed).
4. Each successful entry sets `mal_synced_at`. A partial failure gives job state `partial` with per-entry errors listed.
5. Deletes are **not** propagated in v1. That's a data-loss risk; it can become an explicit opt-in later.
- Built (Phase 4), on `/settings/connections` (the profile page arrives in Phase 5): **Preview** queues a `mal_sync` job with `phase: preview`, which reads both MAL lists and stores the diff (counts + a few titles per bucket) in `user_job.report`; nothing is sent. **Sync N changes** queues `phase: apply` with the policy; the job **reads MAL and diffs again** rather than trusting the preview, then PATCHes `add` + `update` (+ `conflict` under *local always wins*). Diff buckets (`server/mal/sync-diff.ts`, pure): no MAL ID or custom → skipped; not on MAL → add; same values → unchanged; different and MAL's `updated_at` newer → conflict; else update. Titles only on MAL are ignored. The PATCH sends status, score (0 = none), progress, volumes (manga), rewatching flag and count; dates and notes only when set locally (an empty value would clear MAL's). A title MAL refuses (4xx) is that entry's error (`partial`); an outage or a needed re-auth stops the job, and entries already sent keep their `mal_synced_at`.

## Dev data

Importers **never run against the dev DB at full scale**. `scripts/catalog-snapshot.sh` on the server runs `pg_dump --data-only -t 'media*' -t genre -t tag -t organization -t person …` nightly at 05:00 WIB into `$BACKUP_DIR/catalog/catalog.dump`. `pnpm db:pull-catalog` fetches it with rsync over Tailscale using the existing read-only `rrsync` backup key (no full-shell key; the hourly backup pull mirrors it too) and restores it into the local DB. Importer code is still testable locally with `--limit 200`.
