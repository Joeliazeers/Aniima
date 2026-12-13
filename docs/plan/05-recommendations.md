# 05 — Recommendations

## Sections (4)

| Section | Kind | Pool | Highlight |
|---|---|---|---|
| **New Anime** ★ | anime | Catalog, excluding the user's completed / current / dropped | Rank #1 = hero card |
| **New Manga** ★ | manga | Same rule | Rank #1 = hero card |
| **Rewatch** | anime | The user's own `completed` entries | — |
| **Reread** | manga | The user's own `completed` entries | — |

- **10 items per section per generate** (`config.recs.batchSize = 10`).
- **Cooldown: 6 hours per section, per user** (`config.recs.cooldownHours = 6`). Enforced in the DB (`rec_cooldown`, see 02). The UI only displays it.
- A batch is **persisted** (`rec_batch` / `rec_item`), so opening `/discover` is a single indexed read. Generating is the only expensive operation.
- Cooldown is only consumed if the batch produced at least 1 item. If generation throws, the cooldown claim is rolled back (same transaction).

### Exclusion rule for "New" sections (hard filter, from the spec)
Exclude media where the user has a `list_entry` with status **completed, current, or dropped**.
Also excluded: `rec_feedback = not_interested`, private media, NSFW (unless opted in), and anything shown in the user's **last 2 batches** of that section (freshness). Freshness is relaxed automatically if the pool gets too small.
`planning` and `paused` entries **are allowed** and get a badge ("On your plan list"). The user already showed interest, so these are good picks.

## Preferences (`rec_preference`), shown in a settings sheet on `/discover`

| Control | Type | Default | Applies to |
|---|---|---|---|
| Genres to include | **Multi-select chips** (grouped: Genres / Themes / Demographics) | none = all | New sections (taste picks and surprises): candidate must match **any** selected genre. Rewatch/Reread: ignored (2026-12-01) |
| Genres to exclude | Multi-select chips (collapsed "Advanced") | none | All sections: hard filter |
| Minimum rating | **Slider 0–10, step 0.5, default 7.0** | 7 | New: `score_display >= min`. Rewatch/Reread: applies to **the user's own score**; an unscored title uses the community score, except specials, OVAs, music and one-shots, which sit out (`rewatch.sideFormats`) |
| Formats | Checkboxes (TV, Movie, OVA/ONA… / Manga, Manhwa, Manhua, Light Novel…) | all | All |
| Include NSFW | Toggle | off | All |

Saving preferences does **not** reset cooldowns. A note under the Save button says so: "Applies to your next generate".

## Algorithm v1 — content-based, explainable, cheap

No ML infrastructure. Runs in-process in a server action. **Target < 300 ms** p95 per section on the G15.

### Step 1: Build the taste profile (per user, per kind)
For each list entry, compute a weight `w`:
- Scored: `w = (score − user_mean) / max(user_std, 1)`, clamped to [−2, 2]
- Unscored: completed +0.6, current +0.4, paused +0.1, planning +0.2, dropped −1.0
- Recency decay: × `0.5^(months_since_updated / 18)`

Taste vectors are sparse maps:
- `G[genre] = Σ w`, `T[tag] = Σ w × tag_rank/100`, `S[studio or author] = Σ w`
- L2-normalize each.

Cold start (fewer than 5 entries of that kind): skip personalization, rank by `score_bayes` + popularity inside the preference filters. UI shows: "Rate or import more titles for better picks" + Import-from-MAL CTA.

### Step 2: Candidate generation (one SQL query, indexed)
```sql
SELECT m.id, m.genre_ids, m.score_bayes, m.popularity, m.start_date, m.status
FROM media m
WHERE m.kind = $kind AND m.visibility = 'public'
  AND m.status <> 'not_yet_released'
  AND m.score_display >= $min_score
  AND ($include = '{}' OR m.genre_ids && $include)
  AND NOT (m.genre_ids && $exclude)
  AND ($formats = '{}' OR m.format = ANY($formats))
  AND ($nsfw OR NOT m.is_nsfw)
  AND NOT EXISTS (SELECT 1 FROM list_entry le
                  WHERE le.user_id = $uid AND le.media_id = m.id
                    AND le.status IN ('completed','current','dropped'))
  AND NOT EXISTS (SELECT 1 FROM rec_feedback f WHERE f.user_id = $uid AND f.media_id = m.id)
  AND m.id <> ALL($recently_shown)
ORDER BY m.score_bayes DESC
LIMIT 1500;
```
Then fetch `media_tag` + `media_org` for those ≤1500 IDs in **one** query each (no N+1).

As built (Phase 6, `server/recs/repo.ts`): the list exclusion is a `LEFT JOIN list_entry` that keeps `planning`/`paused` (they come back as `planned`), `score_bayes IS NOT NULL` is required (nothing to rank by otherwise), and **formats apply per kind**: `rec_preference.formats` is one list for both kinds, so only this kind's formats filter it (picking just "TV" doesn't empty the manga sections). Tags and creators come back in one statement (`findFeatures`); creators are animation studios for anime and story / story_art authors for manga. Taste and candidates run in parallel.

### Step 3: Score each candidate
```
relevance = 0.45·cos(G, item_genres) + 0.30·cos(T, item_tags) + 0.10·cos(S, item_orgs)
quality   = normalize(score_bayes)
pop       = log1p(popularity) normalized
final     = 0.60·relevance + 0.25·quality + 0.10·pop + 0.05·jitter
```
- **Franchise rule**: if the candidate has a `prequel` relation the user hasn't completed → replace it with the earliest unwatched entry of that franchise (or drop it). This avoids recommending Season 3 to someone who never saw Season 1. As built: it runs on the best `rerankPool` (100) candidates, walks prequel chains in both stored directions (`franchiseMaxDepth` 10), replaces only with a title in the candidate pool (else drops), and the replacement keeps the sequel's score when that is higher (the franchise earned the slot).
- **Planning boost**: +0.05 if on the plan list.
- `jitter` is seeded by `batch_id`, so regenerating gives variety without randomness dominating.
- All weights live in `config.recs.weights`. Change them → bump `algo_version`.

### Step 4: Diversify (MMR) → the taste picks, then surprises
Maximal Marginal Relevance with λ = 0.75 on genre/tag similarity picks the **`recs.forYou` (4) taste picks**. This stops them from all being isekai.
Rank #1 is the **highlight**. It's the highest-scoring taste pick that also has a banner/cover and a synopsis, so the hero never looks broken.

**Surprises fill the rest of the 10 (2026-12-01, `algoVersion` 2).** The owner's batches felt like the same all-time top list every time, so 6 of 10 are now a draw: `findSurprises` applies step 2's hard filters (one shared clause with `findCandidates`: include and exclude genres, formats, NSFW, min score, list exclusion, not-interested, freshness) over the **whole catalog**, minus the taste picks, ordered by `md5(id || ':' || batch_id)`, so a batch rebuilds the same way. The taste profile plays no part. The franchise rule runs on the draw too (replacement from the taste pool or the draw, else dropped; `// shortcut` in `buildNewPicks`). Freshness gives way when the draw comes back short. Surprise reasons: "Surprise pick · rated **8.40**", plus the picked genres it matches. Order: the taste picks (hero first), then the surprises. `findSurprises` on the owner's account (anime, min 7): 22.6 ms warm (bitmap scan on `media_score_idx`, 4,473 hits, top-N sort of 4,521 rows), 355 ms with a cold cache.

### Step 5: Reasons (stored in `rec_item.reasons`)
Up to 2 short, honest strings from the strongest contributing features. Stored as structured objects (`{kind: "rated" | "creator" | "genres" | "plan" | "score" | "surprise", …}`), worded by the UI. A **favorite** is a title the user scored ≥ 8 (`config.recs.reasons.favoriteScore`); "rated" names the favorite sharing the most tags (at least 3), "creator" needs 2 favorites. In cold start the ranking ignores the taste profile, so only the reasons it didn't use are given (picked genres, plan list, else "Rated 8.9 on MyAnimeList"):
- "Because you rated **Frieren** 10" (top-weighted entry sharing tags)
- "Matches your picks: **Drama, Psychological**"
- "From **MAPPA**, who made 3 of your favorites"
- "On your plan list"

### Rewatch / Reread: a seeded draw (2026-12-01)
Pool: the user's `completed` entries of that kind, excluding `is_repeating = true` and titles finished in the last 90 days, under **exclude genres**, formats and NSFW (include genres don't apply). Minimum rating is checked against **the user's own score**; an unscored title uses the community score, except in `rewatch.sideFormats` (special, OVA, music, one-shot), which sit out.

The 10 are a **draw seeded by the batch id** (`pickRewatch`: `jitter(batch_id, id)`), not a score: love, time since, sequels, taste and repeat counts no longer weigh in (they made Rewatch 9 of 10 "a sequel is coming"). Titles the last 2 batches showed go after the others, so a small pool (the owner's 27 rereadable manga) tops up in a new order instead of repeating the same list. `rec_item.score` holds the draw position. Reasons are unchanged and shown when true: the coming sequel, the user's own score when ≥ 8, then "Finished N months/years ago" (at least one always applies).

Fewer than 10 eligible entries → show what exists, and say why ("You've completed 4 manga; more appear as you finish titles").

Before 2026-12-01 (`algoVersion` 1) this section was scored (0.45 love + 0.25 time since + 0.20 sequel + 0.10 taste − 0.10 repeats, include-genre +0.05, MMR). Pool query: 9 ms on demo_reader (800 completed, `list_entry_user_status_idx`).

## /discover layout (structure)

```
┌───────────────────────────────────────────────────────────────┐
│ Discover                          [⚙ Preferences]             │
│ [ Anime | Manga ]   ← segmented control (remembered)          │
│ ┌──── Hero: #1 of the chosen kind's New section ────────────┐ │
│ │ banner · title · score · genres · reasons · [Plan] [Open] │ │
│ └───────────────────────────────────────────────────────────┘ │
│                                                               │
│ New for you — Anime          ⟳ Generate  (next in 3h 12m ◔)   │
│ [card][card][card][card][card][card][card][card][card]  →     │
│                                                               │
│ Worth a rewatch              ⟳ Generate  (ready)              │
│ [card][card][card][card][card] …                              │
└───────────────────────────────────────────────────────────────┘
```
- From 1024px: 5-column grid (2 rows of 5). Below 1024px: one horizontal snap-scroll row per section (decided 2026-10-15; DESIGN.md "Grid & Container" records the exception to auto-fill).
- Hero (decided 2026-10-15, replaces the 2-slide carousel): one hero, rank #1 of the New section for the kind the segmented control shows. No carousel, no autoplay, no hidden slide. #1 also stays in the grid.
- Card (DESIGN.md `media-card` rec): cover, title, reason line, ≤ 2 genre tags, score on the cover; a plan-list pick wears the normal status ribbon. Actions live in the always-visible More menu like every card (no long-press): **Plan**, **Watching/Reading**, **Not interested** (New sections only; the card becomes a same-size "Hidden · Undo" tile), Open = tap the card.
- Generate button states: *ready* → *generating (skeleton cards)* → *cooldown with countdown ring + exact time on hover* ("Available at 15:42"). The countdown is computed client-side from `next_available_at`. No polling.
- First visit with no batches: one prominent "Generate my recommendations" button that generates all 4 sections, each claiming its own cooldown.

As built (Phase 6): `generateSection` (`server/recs/service.ts`) claims the cooldown (`server/recs/cooldown.ts`, the SQL in 02), inserts the batch (its id seeds the jitter), builds and stores the picks in **one transaction**; an empty or failing generate rolls the claim back. `generateAll` runs the four sections one after another. `/discover` reads both sections of the chosen kind in one statement (`findSections`: cooldown, latest batch, items with their media, minus not-interested titles; 3.7 ms on demo_watcher) and the list state of those titles. The kind is `?kind=`, else the `discover_kind` cookie the segmented control writes. The waiting label uses `config.timezone` on server and client alike, so it never mismatches on hydration; the ring and the flip back to ready tick every 30 s on the client, no polling. A rewatch/reread section that finds nothing says so and keeps its button (no cooldown spent).

## "Not interested" (as built, Phase 6)
New sections only (the More menu of a card not on the list). `rec_feedback` gets the row at once and the card becomes a same-size "Hidden" tile with Undo (focus moves to Undo, then back to the card's More button); no refresh, so the row keeps its shape. Undo deletes the row. A reload omits the title from the stored batch (`findSections` filters feedback), and every later New generate excludes it. Rewatch / Reread cards have no "Not interested". The worker's `recs_prune` (daily 02:45 WIB) keeps the newest 5 batches per user and section.

## Abuse & limits
- Server-side cooldown is the real limit. Also a per-user global cap of 4 generations / 6 h (implicit: 4 sections).
- Admin can reset a user's cooldowns (audit-logged).

## Tests (must exist before shipping)
- Exclusion rule: completed/current/dropped are never returned (property test over random lists).
- Cooldown: two concurrent generate calls → exactly one succeeds.
- Preferences: include/exclude/min_score respected. min_score default = 7.0.
- Determinism: same `batch_id` seed → same output, surprises and Rewatch draws included.
- New batches: 4 taste picks then surprises, no duplicates, short (never padded) under strict filters; an unseen season 2 drawn as a surprise becomes season 1 or drops.
- Rewatch/Reread: own score for min rating, unscored side formats out, include genres ignored; a pool under 10 tops up in a new order.
- Perf: seeded DB with 140k media + a 2k-entry user list → p95 < 300 ms.

## Similar titles (detail page, as built 2026-10-24)

A "Similar anime / manga" row of 12 cards under Related. Not personal and not user-submitted like MAL's: it is computed from the catalog, so it needs no cooldown and no list. `findSimilar` (`server/catalog/repo.ts`), cached with the page (`getSimilar`, `use cache`, tags `media:<id>` + `catalog`, hourly).

- **Candidates**: titles sharing any tag with the source (tags are stored from rank 60 up, so a hit is a defining theme). Top `similar.tagPool` (600) by shared weight, then filtered, then the best `rerankPool` (200) re-ranked exactly.
- **Filters**: same kind, public, NSFW only for an opted-in viewer, not `not_yet_released`, `score_display >= similar.minScore` (6.5), and **outside the source's franchise**: everything reachable through `media_relation` in either direction within `franchiseDepth` (6) hops, so Season 3 never appears under Season 1.
- **Score** = `0.65 · tagSim + 0.25 · genreJaccard + 0.10 · score/10`, with `tagSim = Σ min(rank_a, rank_b) / √(Σ rank_a · Σ rank_b)` over shared tags. Weights in `config.similar`.
- **No row** for a title without tags (about 2/3 of the manga catalog, mostly obscure ones: 25k of its 141k titles score ≥ 6.5). A genre-only fallback is the next step if that bites.
- **Not covered**: sibling parts that have no relation row (JoJo's manga parts) still show up. No index added: the tag join is a scan of `media_tag` (277k rows).

Evidence (dev DB, 176k media, warm, `findSimilar` end to end): JoJo SBR manga 77 ms (28 tags, the heaviest shape), Shingeki no Kyojin 36 ms, Frieren 30 ms. The prototype with `EXPLAIN (ANALYZE, BUFFERS)`: seq scan of `media_tag` 15 ms, hash join 53k rows, 600-row top-N, 300 primary-key probes into `media`; 50 ms total. An index on `media_tag (tag_id, rank DESC) INCLUDE (media_id)` brought it to 36 ms, not worth a migration while the row is cached.

## v2 ideas (not now)
Collaborative filtering (item-item co-occurrence across users once you have users), and pgvector embeddings of synopses to sharpen "similar" (see above), and user-submitted recommendations like MAL's.
