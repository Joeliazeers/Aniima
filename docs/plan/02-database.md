# 02 — Database (PostgreSQL 18 + Drizzle)

Extensions: `pg_trgm`, `unaccent`, `citext`.
Conventions: `snake_case`, `bigint generated always as identity` PKs (except auth tables Better Auth defines), `timestamptz` everywhere, `created_at`/`updated_at` default `now()`.

## Enums (single source: `pgEnum` in Drizzle → TS unions derived from it)

```
media_kind        : anime | manga
media_format      : tv | tv_short | movie | ova | ona | special | music |
                    manga | manhwa | manhua | novel | light_novel | one_shot | doujin
release_status    : not_yet_released | releasing | finished | hiatus | cancelled
season            : winter | spring | summer | fall
visibility        : public | private            -- private = user-made custom entry
list_status       : current | planning | completed | dropped | paused
                    -- current = watching/reading; paused = MAL "on hold"
list_view         : table | grid               -- /list view, remembered per user
user_role         : user | admin
provider          : mal | anilist | anidb | kitsu | offline_db | manual
rec_section       : new_anime | new_manga | rewatch_anime | reread_manga
rec_feedback_kind : not_interested
job_kind          : mal_import | mal_sync | catalog_refresh | catalog_seed | catalog_quick_add
job_state         : queued | running | succeeded | failed | partial
audit_action      : create | update | delete | retry | disable | enable | reset_password | reset_cooldown
audit_entity      : media | user | job
genre_group       : genre | theme | demographic
org_role          : animation_studio | producer | publisher | serialization
person_role       : story | art | story_art
relation_type     : prequel | sequel | side_story | adaptation | parent | alternative | spin_off | other
```
Every fixed value set in this doc is a `pgEnum`, including the ones the tables below mention inline.

UI labels map per kind: `current` → "Watching"/"Reading", `planning` → "Plan to watch/read".

## Auth (Better Auth-managed)

`user`, `session`, `account`, `verification`, `rate_limit`: Better Auth's tables, written by hand in `server/db/schema/auth.ts` (property names are Better Auth's field names, columns are snake_case; text IDs Better Auth generates). `user` maps Better Auth's `name` to `display_name` and `image` to `avatar_url`, keeps its required `email` (synthetic, see 04 §4.1), and adds:

| column | type | notes |
|---|---|---|
| username | citext unique not null | 3–20 chars, `^[a-z0-9_]+$` |
| display_name | text not null | Better Auth's `name`; the username when none was given |
| role | user_role default 'user' | |
| birthdate | date null | |
| show_age | boolean default false | |
| region | text null | ISO 3166 alpha-2 from `config.streaming.regionChoices`; where "Watch on" looks. NULL = guess from the browser's `Accept-Language` (settings, 2026-10-20) |
| show_nsfw | boolean default false | |
| avatar_url | text null | |
| disabled_at | timestamptz null | admin can disable |

## Catalog

### `media`
| column | type | notes |
|---|---|---|
| id | bigint PK | |
| kind | media_kind | |
| format | media_format | |
| title_romaji / title_english / title_native | text | `title_romaji` not null |
| synonyms | text[] default '{}' | |
| slug | text | for URLs only, not unique-critical |
| synopsis | text | sanitized (strip HTML except `<br><i><b>`) |
| status | release_status | |
| episodes | int null | anime |
| chapters / volumes | int null | manga |
| duration_min | smallint null | per-episode |
| season / season_year | season null / smallint null | anime |
| start_date / end_date | date null | only a complete provider date (year, month and day); a partial one is stored as null, never padded to the 1st. A day past the month's end (AniList has `2016-06-31`) is clamped to the month's last day and counted in `import_run.notes.clampedDates`; an impossible month or year gives null |
| start_year / end_year | smallint null | filled whenever the provider gives a real year, 1–9999 (upcoming titles often have only a year) |
| cover_url / banner_url | text | |
| trailer_youtube_id | text | Anime only: the YouTube video id AniList lists (11 chars, validated in `providers/shared.ts`). Filled by the AniList import/refresh; the detail page's fallback when MAL lists no PV (CSP `frame-src https://www.youtube-nocookie.com`) |
| mal_videos | jsonb | Anime only: MAL's PVs `[{youtubeId, title}]`, oldest first, at most 2 (`config.catalog.maxVideos`), YouTube URLs only (`fields=videos`: the detail fetch, or the `catalog_enrich_mal_videos` backfill). `[]` = MAL was asked and has none; NULL = never asked. MAL-exclusive field (03, Field ownership). The detail page shows these first (decided 2026-10-20) |
| streaming_links | jsonb | Anime only: AniList `externalLinks` of type STREAMING, enabled, http(s), one per site: `[{site, url, icon, color}]`, icon only from `s4.anilist.co`, color `#rrggbb`. AniList-exclusive field. The detail page's "Watch on" logos |
| cover_color | text null | AniList dominant color → instant placeholder |
| genre_ids | smallint[] default '{}' | **denormalized on purpose** (GIN, fast `&&`/`@>` filters); integrity checked by importer |
| score_mal | numeric(4,2) null | MAL mean |
| score_anilist | smallint null | 0–100 |
| score_display | numeric(4,2) **generated** | `coalesce(score_mal, score_anilist/10.0)` |
| score_bayes | numeric(5,3) | weighted rating, recomputed by job, used for ranking |
| popularity | int default 0 | AniList popularity / MAL members |
| is_nsfw | boolean default false | |
| visibility | visibility default 'public' | |
| owner_id | text null | only for private custom entries. The FK to Better Auth's `user` is added in Phase 2's migration (that table doesn't exist before) |
| search_doc | tsvector **generated** | `public.media_search_doc(title_romaji, title_english, title_native, synonyms)`, see below |
| created_at / updated_at | timestamptz | |

CHECK: `(visibility = 'private') = (owner_id IS NOT NULL)`
CHECK: `kind = 'anime' OR (episodes IS NULL AND season IS NULL)`

**Search function.** Postgres only accepts IMMUTABLE expressions in a generated column, and `unaccent()` and `array_to_string()` are not. A hand-written migration creates the extensions, then this function:
```sql
CREATE FUNCTION public.media_search_doc(romaji text, english text, native text, synonyms text[])
RETURNS tsvector LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT to_tsvector('simple'::regconfig, public.unaccent('public.unaccent'::regdictionary,
    concat_ws(' ', romaji, english, native, array_to_string(synonyms, ' '))))
$$;
```
Everything is schema-qualified, so the result can't change with `search_path` (an unqualified `unaccent` inside an IMMUTABLE function is a known restore/replica hazard). IMMUTABLE is our promise, not Postgres's: if the unaccent rules file ever changes, regenerate with `UPDATE media SET title_romaji = title_romaji`.

### `media_external_id`
| column | type | notes |
|---|---|---|
| provider / kind / external_id | provider / media_kind / **integer** | **PK**. Kind is in the key because MAL anime #1 ≠ MAL manga #1. Every v1 provider (MAL, AniList, AniDB, Kitsu) uses numeric IDs |
| media_id | bigint FK media on delete cascade | Index `(media_id)` |
| source_hash | text null | Hash of **this provider's** normalized record. Null for a cross-ID learned from another provider (e.g. AniList's `idMal`) until that provider is fetched itself |
| fetched_at | timestamptz null | Last time a job fetched this ID from its provider, whether or not anything changed. Null = never fetched. MAL enrich and `catalog_refresh_finished` order by it and resume from it (03). Hash-gated upserts never touch it; one `UPDATE` per batch stamps it |
| updated_at | timestamptz | |

The hash lives here, one per provider record, not on `media`. A single `media.source_hash` would be overwritten by whichever provider wrote last, so AniList and MAL would see each other's hash as a change and rewrite the row on every run.

**offline-DB records** have no ID of their own (an entry is a list of other sites' URLs). Their hash goes in a slot row `('offline_db', 'anime', external_id = media.id)`. Identity resolution never reads `offline_db` rows; it finds the media through the entry's MAL/AniList/AniDB/Kitsu cross-IDs, then reads or writes the slot by `media.id`.

### `genre`
`id smallint PK, name text unique, group genre_group`.

### `tag` / `media_tag`
AniList tags (finer than genres: "Time Travel", "Female Protagonist"). `media_tag(media_id, tag_id, rank smallint)` PK `(media_id, tag_id)`; only `rank >= 60` is stored. Used by the recommender.

### `organization` / `media_org`
Studios, producers, publishers, magazines. `organization(id, name text unique, anilist_id int null unique)`. `media_org(media_id, org_id, role org_role)`.

### `person` / `media_person` (manga authors only in v1)
`person(id, name text unique, anilist_id int null unique)`. `media_person(media_id, person_id, role person_role)`.

Organizations and people are **matched by name** in v1. `anilist_id` is recorded when AniList supplies it, so two different people with the same name can be split later without re-importing.

### `media_relation`
`(media_id, related_media_id, relation relation_type)` PK, plus an index on `(related_media_id)` for the reverse direction.
Used for: "Season 2 is airing" boosts, and to avoid recommending a sequel when the user hasn't seen the prequel.

A row is written **only when both media exist**. During a seed, the related title often isn't imported yet. But the later-imported side of a pair always finds the earlier one, so at least one direction of every pair gets stored. Readers therefore query **both directions** and translate with one inverse map in code (prequel↔sequel, side_story/spin_off→parent; adaptation and alternative are their own inverse). No pending-relations table is needed.

## User data

### `list_entry`
| column | type | notes |
|---|---|---|
| id | bigint PK | |
| user_id | FK user on delete cascade | |
| media_id | FK media (no action) | a listed title can't be deleted; NO ACTION rather than RESTRICT so deleting a user cascades through their custom media and its entries in one statement |
| status | list_status | |
| progress | int default 0 | episodes or chapters |
| progress_volumes | int default 0 | manga |
| total_override | int null | the user's **"max episode/chapter"** when the catalog total is unknown |
| score | smallint null | 1–10 (same as MAL → lossless sync) |
| repeat_count | smallint default 0 | rewatch/reread count |
| is_repeating | boolean default false | |
| started_at / finished_at | date null | |
| notes | text null (≤ 2000) | |
| updated_at | timestamptz | the conflict-resolution clock for MAL sync |
| mal_synced_at | timestamptz null | |

UNIQUE `(user_id, media_id)`
CHECK `progress, progress_volumes, repeat_count >= 0`, `total_override > 0`, `score BETWEEN 1 AND 10`, `char_length(notes) <= 2000`
Index `(user_id, status, updated_at DESC)` → list page, profile rows
The UNIQUE `(user_id, media_id)` index serves the recommendation exclusion anti-join. No `INCLUDE (status)` index: measured in Phase 6 inside `BEGIN … ROLLBACK` on demo_reader (2k entries), the candidate query took 24–30 ms with or without it, because the planner hash-joins the user's whole list (a seq scan or the status index) rather than probing per media.

`user.list_view` (`list_view` enum: table | grid, default table): the `/list` view, remembered per user (04 §4.3).

`user.profile_public` (boolean, default true; Phase 5): false = only the owner sees `/u/<username>` and its stats; everyone else gets the 404 page. `user.show_age` + `user.birthdate` (both optional) give the age on the profile.

### `mal_link`
`user_id PK`, `mal_user_id`, `mal_username`, `access_token_enc bytea`, `refresh_token_enc bytea`, `expires_at`, `reauth_required_at` (set when a refresh fails: the UI asks to link again), `last_import_at`, `last_sync_at`, `created_at`. Blobs are `iv | tag | ciphertext` (`lib/crypto.ts`).
Tokens are AES-256-GCM encrypted with `TOKEN_ENCRYPTION_KEY`. They are never logged or sent to the client.

### `user_job` (user-visible job status; pg-boss holds the actual queue)
`id, user_id, kind job_kind, state job_state, params jsonb, total int, done int, errors jsonb, report jsonb, created_at, finished_at`. `params` is the job's input (import source, the parsed XML entries, the sync policy), so the pg-boss job carries only `{ userJobId }`; `report` is the outcome (counts per status, the dry-run diff, or a failure message). Index `(user_id, created_at DESC)` for the settings page. Phase 7: Admin → Quick add is a `catalog_quick_add` user job of the admin: `params` = `{provider, kind, id}`, `report` = the fetched normalized record (plus `savedMediaId` once saved) or `{error}`.
Partial unique index `(user_id, kind) WHERE state IN ('queued','running')` → **one running import/sync per user**, enforced by the DB.

## Recommendations

### `rec_preference`
`user_id PK, include_genre_ids smallint[] default '{}', exclude_genre_ids smallint[] default '{}', min_score numeric(3,1) default 7.0, formats media_format[] default '{}', include_nsfw boolean default false, updated_at`.

### `rec_cooldown`
`(user_id, section)` PK, `next_available_at timestamptz`.
The claim is atomic (no race on a double-click):
```sql
INSERT INTO rec_cooldown (user_id, section, next_available_at)
VALUES ($1, $2, now() + interval '6 hours')
ON CONFLICT (user_id, section) DO UPDATE
  SET next_available_at = excluded.next_available_at
  WHERE rec_cooldown.next_available_at <= now()
RETURNING next_available_at;      -- 0 rows ⇒ still cooling down
```

### `rec_batch` / `rec_item`
`rec_batch(id, user_id, section, algo_version smallint, prefs_snapshot jsonb, created_at)`
`rec_item(batch_id, rank smallint, media_id, score real, reasons jsonb)` PK `(batch_id, rank)`
Index `rec_batch(user_id, section, created_at DESC)`. Keep the last 5 batches per section; a cleanup job prunes the rest.

### `rec_feedback`
`(user_id, media_id)` PK, `kind rec_feedback_kind` (`not_interested`), `created_at`. These are excluded from all future "new" sections.

`rec_item.media_id` and `rec_feedback.media_id` cascade on a media delete (an admin merge), unlike `list_entry`: a stored pick is not user data worth blocking a merge for.

**Evidence (Phase 6, dev DB: 176k media, demo_reader's 2,001 manga entries, warm):** `tasteEntries` 41 ms (2,001 PK lookups into media, `media_tag` and `media_person` PKs), `findCandidates` 24 ms (bitmap on `media_score_idx`, top-N heapsort to 1,500), `findFeatures` 26 ms (1,500 PK probes each into `media_tag`/`media_person`), `findPrequels` 3 ms (169 probes each on the relation PK and `media_relation_related_idx`). Full plans: the message of the commit `feat(recs): taste profile, candidates, scorer, MMR, reasons`.

## Admin / ops

- `audit_log(id, actor_id, action, entity, entity_id, diff jsonb, at)`. Written for every admin mutation, in the mutation's transaction where it has one. Built in Phase 7 (migration 0014): `actor_id` → `user` ON DELETE SET NULL (the line outlives the admin), `action audit_action`, `entity audit_entity`, `entity_id` text (a media id, a user id, or `queue/uuid` for a pg-boss job), `diff` = `{field: [before, after]}` (passwords never enter it). Read newest first by `id` (the identity follows insert order), so the PK serves the page and `(entity, id DESC)` the entity filter. No retention: a handful of rows a day.
- `import_run(id, provider, kind job_kind, started_at, finished_at, inserted, updated, skipped, failed, notes jsonb default '{}')`. `notes` is `{job?: string, cursor?: string, conflicts: [{provider, kind, externalId, mediaIds: [..]}], clampedDates?: {count, examples: [{provider, kind, externalId, field, raw}]}, failedRecords?: [{provider, kind?, externalId, error}]}`: the pg-boss job that wrote the run, the resume cursor for the AniList ID sweep (last swept ID), every identity conflict, which Admin → Duplicates reads, and how many provider dates were clamped, with the first `clampedDateExamples` (5) as examples, and every record Postgres rejected or ID the provider refused (03, "Upsert strategy" and "Rate limiting"; no `kind` for an AniList seed ID).

## Indexes summary (catalog)

```sql
CREATE INDEX media_kind_status_idx   ON media (kind, status);
CREATE INDEX media_season_idx        ON media (kind, season_year, season) WHERE kind = 'anime';
CREATE INDEX media_rank_idx          ON media (kind, score_bayes DESC NULLS LAST) WHERE visibility = 'public';  -- rank queries must say NULLS LAST too
-- Browse sorts (keyset order = index order; queries must say DESC NULLS LAST to match):
CREATE INDEX media_popularity_idx    ON media (kind, popularity DESC, id DESC) WHERE visibility = 'public';
CREATE INDEX media_start_idx         ON media (kind, start_date DESC, id DESC) WHERE visibility = 'public' AND start_date IS NOT NULL;
CREATE INDEX media_score_idx         ON media (kind, score_display DESC) WHERE visibility = 'public' AND score_display IS NOT NULL;
CREATE INDEX media_start_year_idx    ON media (kind, start_year) WHERE visibility = 'public';
CREATE INDEX media_relation_related_idx ON media_relation (related_media_id);
CREATE INDEX media_genres_gin        ON media USING gin (genre_ids);
CREATE INDEX media_search_gin        ON media USING gin (search_doc);
CREATE INDEX media_title_trgm        ON media USING gin (title_romaji gin_trgm_ops);
CREATE INDEX media_title_en_trgm     ON media USING gin (title_english gin_trgm_ops);
CREATE INDEX media_private_owner_idx ON media (owner_id) WHERE visibility = 'private';
```

Rule: every new query on a large table gets an `EXPLAIN (ANALYZE, BUFFERS)` check in the PR description if it runs on the browse, list or recs path.

## Size estimate (fits easily on the G15)

~42k anime and ~100k+ manga/novels. With tags and relations that's well under 2 GB including indexes. User tables are tiny by comparison.

## Evidence

`EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)` for the Phase 1A catalog upsert, 2026-10-13. Run on a throwaway database with 150k synthetic media (45k anime, 105k manga) and 315k `media_external_id` rows (an AniList ID per media, a MAL cross-ID on 80%, an offline_db slot per anime), then `ANALYZE`. The SQL is the text in `server/catalog/repo.ts`.

**Identity lookup** (`findIdentities`): a 500-record AniList batch, so 1000 keys (450 known titles and 50 new, each with its AniList ID and MAL cross-ID).

```
 Nested Loop (actual time=4.616..5.943 rows=808.00 loops=1)
   Buffers: shared hit=5971
   ->  HashAggregate (actual time=4.594..4.627 rows=448.00 loops=1)
         Group Key: m.media_id
         Batches: 1  Memory Usage: 64kB
         Buffers: shared hit=3819
         ->  Nested Loop (actual time=0.560..4.450 rows=812.00 loops=1)
               Buffers: shared hit=3819
               ->  Function Scan on jsonb_to_recordset k (actual time=0.526..0.595 rows=1000.00 loops=1)
                     Buffers: shared hit=7
               ->  Index Scan using media_external_id_provider_kind_external_id_pk on media_external_id m (actual time=0.004..0.004 rows=0.81 loops=1000)
                     Index Cond: ((provider = k.provider) AND (kind = k.kind) AND (external_id = k.id))
                     Index Searches: 1000
                     Buffers: shared hit=3812
   ->  Index Scan using media_external_id_media_idx on media_external_id e (actual time=0.002..0.003 rows=1.80 loops=448)
         Index Cond: (media_id = m.media_id)
         Index Searches: 448
         Buffers: shared hit=2152
 Planning:
   Buffers: shared hit=441
 Planning Time: 2.261 ms
 Execution Time: 6.104 ms
```

**Hash-gated upsert** (`upsertOwnIds`): 450 own rows, 400 with an unchanged hash and 50 changed. Run inside `BEGIN … ROLLBACK`.

```
 Insert on media_external_id (actual time=7.689..8.880 rows=50.00 loops=1)
   Conflict Resolution: UPDATE
   Conflict Arbiter Indexes: media_external_id_provider_kind_external_id_pk
   Conflict Filter: (media_external_id.source_hash IS DISTINCT FROM excluded.source_hash)
   Rows Removed by Conflict Filter: 400
   Tuples Inserted: 0
   Conflicting Tuples: 450
   Buffers: shared hit=2754
   ->  Function Scan on jsonb_to_recordset v (actual time=0.495..0.615 rows=450.00 loops=1)
 Planning Time: 0.070 ms
 Execution Time: 9.023 ms
```

Both plans use index scans only (no sequential scan), and every buffer is a hit. Unchanged records cost one PK probe and are dropped by the conflict filter, and `RETURNING` yields exactly the 50 changed rows.

### Phase 1C: browse and search (`server/catalog/repo.ts`, `browseMedia`)

`EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)`, second (warm) run, 2026-10-14. Dev DB with the real catalog (34,840 anime, 141,079 manga), migration 0004 applied, `ANALYZE`d, session `random_page_cost = 1.1`, `work_mem = 16MB`, `pg_trgm.word_similarity_threshold = 0.5`. Public, non-NSFW, `LIMIT 49` (page size 48 + 1). Every query is under the 50 ms budget (07).

| Query | Execution |
|---|---|
| Anime, sort popularity, page 1 | 0.237 ms |
| Manga, sort newest | 0.221 ms |
| Manga, score ≥ 9 | 0.158 ms |
| Manga, sort score | 0.300 ms |
| Manga, year 1985 | 1.385 ms |
| Anime, Action + Romance | 1.360 ms |
| Full-text "love" (tier 0) | 12.164 ms |
| "attack on titn": tier 0 finds nothing | 3.182 ms |
| "attack on titn": tier 1 (trigram) | 8.092 ms |

Typo search is two statements: tier 0 (3.2 ms, empty) then tier 1 (8.1 ms), about 11 ms in total. They stay separate on purpose: one statement OR-ing the full-text and trigram conditions measured 122–134 ms.

Plans (the `Index Scan using media_*_idx` lines are the point: sorted output comes straight off the partial indexes, no sort node except where noted):

**Anime, sort popularity, page 1**
```
                                             QUERY PLAN                                             
----------------------------------------------------------------------------------------------------
 Limit (actual time=0.023..0.169 rows=49.00 loops=1)
   Buffers: shared hit=43
   ->  Index Scan using media_popularity_idx on media (actual time=0.022..0.165 rows=49.00 loops=1)
         Index Cond: (kind = 'anime'::media_kind)
         Filter: (NOT is_nsfw)
         Index Searches: 1
         Buffers: shared hit=43
 Planning:
   Buffers: shared hit=394
 Planning Time: 2.820 ms
 Execution Time: 0.237 ms
(11 rows)
```

**Manga, sort newest**
```
                                          QUERY PLAN                                           
-----------------------------------------------------------------------------------------------
 Limit (actual time=0.038..0.206 rows=49.00 loops=1)
   Buffers: shared hit=63
   ->  Index Scan using media_start_idx on media (actual time=0.038..0.202 rows=49.00 loops=1)
         Index Cond: ((kind = 'manga'::media_kind) AND (start_date <= CURRENT_DATE))
         Filter: (NOT is_nsfw)
         Rows Removed by Filter: 20
         Index Searches: 1
         Buffers: shared hit=63
 Planning:
   Buffers: shared hit=25
 Planning Time: 0.219 ms
 Execution Time: 0.221 ms
(12 rows)
```

**Manga, score ≥ 9**
```
                                             QUERY PLAN                                              
-----------------------------------------------------------------------------------------------------
 Limit (actual time=0.132..0.133 rows=12.00 loops=1)
   Buffers: shared hit=20
   ->  Sort (actual time=0.131..0.132 rows=12.00 loops=1)
         Sort Key: popularity DESC NULLS LAST, id DESC NULLS LAST
         Sort Method: quicksort  Memory: 28kB
         Buffers: shared hit=20
         ->  Index Scan using media_score_idx on media (actual time=0.030..0.075 rows=12.00 loops=1)
               Index Cond: ((kind = 'manga'::media_kind) AND (score_display >= '9'::numeric))
               Filter: (NOT is_nsfw)
               Index Searches: 1
               Buffers: shared hit=14
 Planning:
   Buffers: shared hit=8
 Planning Time: 0.170 ms
 Execution Time: 0.158 ms
(15 rows)
```

**Manga, sort score**
```
                                             QUERY PLAN                                              
-----------------------------------------------------------------------------------------------------
 Limit (actual time=0.173..0.273 rows=49.00 loops=1)
   Buffers: shared hit=58
   ->  Incremental Sort (actual time=0.173..0.269 rows=49.00 loops=1)
         Sort Key: score_display DESC NULLS LAST, id DESC NULLS LAST
         Presorted Key: score_display
         Full-sort Groups: 2  Sort Method: quicksort  Average Memory: 34kB  Peak Memory: 34kB
         Buffers: shared hit=58
         ->  Index Scan using media_score_idx on media (actual time=0.015..0.191 rows=50.00 loops=1)
               Index Cond: (kind = 'manga'::media_kind)
               Filter: ((NOT is_nsfw) AND (score_bayes IS NOT NULL))
               Index Searches: 1
               Buffers: shared hit=52
 Planning:
   Buffers: shared hit=8
 Planning Time: 0.132 ms
 Execution Time: 0.300 ms
(16 rows)
```

**Manga, year 1985**
```
                                                QUERY PLAN                                                 
-----------------------------------------------------------------------------------------------------------
 Limit (actual time=1.344..1.349 rows=49.00 loops=1)
   Buffers: shared hit=359
   ->  Sort (actual time=1.344..1.346 rows=49.00 loops=1)
         Sort Key: popularity DESC NULLS LAST, id DESC NULLS LAST
         Sort Method: top-N heapsort  Memory: 50kB
         Buffers: shared hit=359
         ->  Index Scan using media_start_year_idx on media (actual time=0.037..1.199 rows=374.00 loops=1)
               Index Cond: ((kind = 'manga'::media_kind) AND (start_year = 1985))
               Filter: (NOT is_nsfw)
               Rows Removed by Filter: 9
               Index Searches: 1
               Buffers: shared hit=359
 Planning:
   Buffers: shared hit=6
 Planning Time: 0.137 ms
 Execution Time: 1.385 ms
(16 rows)
```

**Anime, Action + Romance**
```
                                             QUERY PLAN                                             
----------------------------------------------------------------------------------------------------
 Limit (actual time=0.060..1.342 rows=49.00 loops=1)
   Buffers: shared hit=503
   ->  Index Scan using media_popularity_idx on media (actual time=0.060..1.337 rows=49.00 loops=1)
         Index Cond: (kind = 'anime'::media_kind)
         Filter: ((NOT is_nsfw) AND (genre_ids @> '{31,77}'::smallint[]))
         Rows Removed by Filter: 504
         Index Searches: 1
         Buffers: shared hit=503
 Planning:
   Buffers: shared hit=48
 Planning Time: 0.461 ms
 Execution Time: 1.360 ms
(12 rows)
```

**Full-text "love" (tier 0)**
```
                                             QUERY PLAN                                              
-----------------------------------------------------------------------------------------------------
 Limit (actual time=0.649..12.137 rows=49.00 loops=1)
   Buffers: shared hit=2370
   ->  Index Scan using media_popularity_idx on media (actual time=0.649..12.126 rows=49.00 loops=1)
         Index Cond: (kind = 'anime'::media_kind)
         Filter: ((NOT is_nsfw) AND (search_doc @@ '''love'':*'::tsquery))
         Rows Removed by Filter: 1006
         Index Searches: 1
         Buffers: shared hit=2370
 Planning:
   Buffers: shared hit=31
 Planning Time: 0.528 ms
 Execution Time: 12.164 ms
(12 rows)
```

**"attack on titn": tier 0 finds nothing**
```
                                                   QUERY PLAN                                                   
----------------------------------------------------------------------------------------------------------------
 Limit (actual time=3.017..3.017 rows=0.00 loops=1)
   Buffers: shared hit=21
   ->  Sort (actual time=3.016..3.017 rows=0.00 loops=1)
         Sort Key: popularity DESC NULLS LAST, id DESC NULLS LAST
         Sort Method: quicksort  Memory: 25kB
         Buffers: shared hit=21
         ->  Bitmap Heap Scan on media (actual time=2.989..2.989 rows=0.00 loops=1)
               Recheck Cond: (search_doc @@ '''attack'':* & ''on'':* & ''titn'':*'::tsquery)
               Filter: ((NOT is_nsfw) AND (visibility = 'public'::visibility) AND (kind = 'anime'::media_kind))
               Buffers: shared hit=21
               ->  Bitmap Index Scan on media_search_gin (actual time=2.978..2.978 rows=0.00 loops=1)
                     Index Cond: (search_doc @@ '''attack'':* & ''on'':* & ''titn'':*'::tsquery)
                     Index Searches: 1
                     Buffers: shared hit=21
 Planning:
   Buffers: shared hit=2
 Planning Time: 0.273 ms
 Execution Time: 3.182 ms
(18 rows)
```

**"attack on titn": tier 1 (trigram)**
```
                                                                                                  QUERY PLAN                                                                                                  
--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
 Limit (actual time=7.637..7.642 rows=29.00 loops=1)
   Buffers: shared hit=244
   ->  Sort (actual time=7.637..7.639 rows=29.00 loops=1)
         Sort Key: (GREATEST(strict_word_similarity('attack on titn'::text, title_romaji), strict_word_similarity('attack on titn'::text, COALESCE(title_english, ''::text)))) DESC, popularity DESC, id DESC
         Sort Method: quicksort  Memory: 35kB
         Buffers: shared hit=244
         ->  Bitmap Heap Scan on media (actual time=5.951..7.545 rows=29.00 loops=1)
               Recheck Cond: (('attack on titn'::text <% title_romaji) OR ('attack on titn'::text <% title_english))
               Rows Removed by Index Recheck: 18
               Filter: ((NOT is_nsfw) AND (visibility = 'public'::visibility) AND (kind = 'anime'::media_kind) AND (('attack on titn'::text <% title_romaji) OR ('attack on titn'::text <% title_english)))
               Rows Removed by Filter: 19
               Heap Blocks: exact=66
               Buffers: shared hit=241
               ->  BitmapOr (actual time=5.909..5.910 rows=0.00 loops=1)
                     Buffers: shared hit=175
                     ->  Bitmap Index Scan on media_title_trgm (actual time=4.455..4.455 rows=15.00 loops=1)
                           Index Cond: (title_romaji %> 'attack on titn'::text)
                           Index Searches: 1
                           Buffers: shared hit=114
                     ->  Bitmap Index Scan on media_title_en_trgm (actual time=1.453..1.453 rows=53.00 loops=1)
                           Index Cond: (title_english %> 'attack on titn'::text)
                           Index Searches: 1
                           Buffers: shared hit=61
 Planning:
   Buffers: shared hit=28
 Planning Time: 1.886 ms
 Execution Time: 8.092 ms
(27 rows)
```

Notes:
- ORDER BY must say `DESC NULLS LAST`, matching how the indexes were created, or the planner won't use them.
- Sort `score` has no `id` in its index (`media_score_idx` is `(kind, score_display DESC)`), so ties on score cost an incremental sort of the few rows in a group (`Full-sort Groups`), still 0.3 ms.
- Sort `score` adds `score_display IS NOT NULL AND score_bayes IS NOT NULL`, and `newest` adds `start_date IS NOT NULL AND start_date <= current_date`: keyset columns can't be NULL, and the first condition is what lets the planner use the partial index.

### Phase 1C: detail page (`server/catalog/repo.ts`, `findMediaDetail`)

`EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)`, warm, 2026-10-14, same dev DB as above. Shingeki no Kyojin (26304): 4 genres, 25 tags, 7 organizations and 21 relations (10 stored forward, 11 reverse), about the heaviest franchise page there is. **Execution 2.07 ms** for the whole page in one statement; every node is an index scan (the `tag` seq scan is a 427-row table). The five nested lists are correlated `json_agg` subplans; the two relation directions are a `UNION ALL` driven by `media_relation_pkey` (forward) and `media_relation_related_idx` (reverse). Outline:

```
 Index Scan using media_pkey on media (actual time=1.353..1.357 rows=1.00 loops=1)
   Filter: ((NOT is_nsfw) AND (kind = 'anime') AND (visibility = 'public'))
   SubPlan 1 (genres)    Index Scan using genre_pkey on genre g            rows=4
   SubPlan 2 (tags)      Index Scan using media_tag_media_id_tag_id_pk     rows=25
   SubPlan 3 (orgs)      Index Only Scan using media_org_..._pk            rows=7
   SubPlan 4 (people)    Index Only Scan using media_person_..._pk         rows=0
   SubPlan 5 (relations) Append
       -> Index Only Scan using media_relation_media_id_related_media_id_relation_pk   rows=10
       -> Index Scan using media_relation_related_idx                                  rows=11
 Planning Time: 9.372 ms
 Execution Time: 2.066 ms
```
