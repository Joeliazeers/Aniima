import { config } from "@/config";
import { logger } from "@/lib/logger";
import {
  ANILIST_MAX_ENTRIES,
  fetchAnilistPage,
} from "@/server/providers/anilist/client";
import type { ProviderBatch } from "@/server/providers/fetch";
import {
  fetchMalMedia,
  fetchMalSeason,
  fetchMalVideos,
} from "@/server/providers/mal/client";
import { ProviderHttpError } from "@/server/providers/fetch";
import type { ExternalId } from "@/server/providers/types";
import type { FailedRecord } from "@/server/db/schema";
import { badIdGuard, fetchAnilistIds } from "./bad-ids";
import {
  findAnimeWithoutMalVideos,
  findDueIds,
  finishImportRun,
  setMalVideos,
} from "./repo";
import { currentAndNextSeason } from "./season";
import {
  type ImportOptions,
  importBatch,
  ownIds,
  recomputeBayes,
  startImportRun,
} from "./service";

// Scheduled catalog jobs (docs/plan/03, "Pipelines"). Progress lives in media_external_id.fetched_at,
// so a stopped run simply continues on its next attempt.

const ACTIVE = ["releasing", "not_yet_released", "hiatus"] as const;
const DONE = ["finished", "cancelled"] as const;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const daysAgo = (days: number) => new Date(Date.now() - days * MS_PER_DAY);
const weekday = (date: Date) =>
  new Intl.DateTimeFormat("en-US", {
    timeZone: config.timezone,
    weekday: "short",
  }).format(date);

/** AniList IDs in `id_in` pages; stamps every ID AniList answered, so a title it dropped is not retried first forever. */
async function importAnilistIds(
  runId: number,
  keys: ExternalId[],
  signal: AbortSignal,
) {
  const guard = badIdGuard();
  for (let i = 0; i < keys.length; i += config.catalog.anilistPageSize) {
    signal.throwIfAborted();
    const chunk = keys.slice(i, i + config.catalog.anilistPageSize);
    const { batch, fetched, bad } = await fetchAnilistIds(chunk, guard, signal);
    await importBatch(runId, batch, fetched, bad);
  }
  await importBatch(runId, { records: [], failed: 0 }, [], guard.release());
}

/**
 * MAL IDs one by one (~1 req/s), imported in upsert-sized batches. Flushes on every exit, abort included;
 * IDs the guard still holds when the job fails are left unfetched for the retry.
 */
async function importMalIds(
  runId: number,
  keys: ExternalId[],
  signal: AbortSignal,
) {
  const log = logger.child({ runId, provider: "mal", due: keys.length });
  const guard = badIdGuard();
  let pending: ProviderBatch = { records: [], failed: 0 };
  let fetched: ExternalId[] = [];
  let bad: FailedRecord[] = [];
  const flush = async () => {
    const batch = { pending, fetched, bad };
    pending = { records: [], failed: 0 };
    fetched = [];
    bad = [];
    await importBatch(runId, batch.pending, batch.fetched, batch.bad);
  };
  try {
    for (const [i, key] of keys.entries()) {
      signal.throwIfAborted();
      try {
        const result = await fetchMalMedia(key.kind, key.id);
        pending.records.push(...result.records);
        pending.failed += result.failed;
        fetched.push(key);
        bad.push(...guard.release());
      } catch (err) {
        bad.push(...guard.hold(key, err));
      }
      if (fetched.length === config.catalog.upsertBatchSize) await flush();
      if ((i + 1) % config.catalog.progressLogEvery === 0)
        log.info({ done: i + 1 }, "MAL fetch progress");
    }
    bad.push(...guard.release());
  } finally {
    await flush();
  }
}

/**
 * Titles a user's MAL list names that the catalog lacks (03, "Import"): fetched like enrichMal, one ID at a
 * time through the MAL limiter, inside the import job (no separate queue). A title MAL no longer has is a
 * bad ID (noted on the run); the import reports that entry.
 */
export async function fetchMissingMal(keys: ExternalId[], signal: AbortSignal) {
  if (!keys.length) return;
  const runId = await startImportRun(
    "mal",
    "catalog_refresh",
    "catalog_fetch_by_mal_id",
  );
  await importMalIds(runId, keys, signal);
  await finishImportRun(runId);
}

/**
 * Titles a user's AniList list names that the catalog lacks (it is seeded from AniList, so rare): `id_in`
 * pages through the AniList limiter, inside the import job. A title AniList no longer has is a bad ID.
 */
export async function fetchMissingAnilist(
  keys: ExternalId[],
  signal: AbortSignal,
) {
  if (!keys.length) return;
  const runId = await startImportRun(
    "anilist",
    "catalog_refresh",
    "catalog_fetch_by_anilist_id",
  );
  await importAnilistIds(runId, keys, signal);
  await finishImportRun(runId);
}

/**
 * MAL scores and missing fields, one ID at a time. Nightly until every MAL ID was fetched once
 * (backfill); after that only on `malReenrichWeekday`, for IDs not fetched for `malEnrichStaleDays`.
 */
export async function enrichMal({ signal, limit = Infinity }: ImportOptions) {
  const backfill =
    (await findDueIds({ provider: "mal", staleBefore: null, limit: 1 }))
      .length > 0;
  if (!backfill && weekday(new Date()) !== config.catalog.malReenrichWeekday)
    return {
      skipped: `backfill done; re-enrich runs on ${config.catalog.malReenrichWeekday}`,
    };
  const keys = await findDueIds({
    provider: "mal",
    staleBefore: backfill ? null : daysAgo(config.catalog.malEnrichStaleDays),
    limit: Math.min(limit, config.catalog.malEnrichMaxPerRun),
  });
  const runId = await startImportRun(
    "mal",
    "catalog_refresh",
    "catalog_enrich_mal",
  );
  await importMalIds(runId, keys, signal);
  await finishImportRun(runId);
  await recomputeBayes();
  return { runId, mode: backfill ? "backfill" : "stale", fetched: keys.length };
}

const NOT_FOUND = 404;
/** Consecutive MAL failures after which the run stops and pg-boss retries it (MAL is down or blocking us). */
const MAX_CONSECUTIVE_FAILURES = 5;

/**
 * MAL's PVs for every anime that was never asked (a one-off backfill; the nightly enrich fills `videos`
 * for what it fetches anyway). One light request per title (`fields=videos`) through the MAL limiter,
 * most popular first. A title MAL no longer has, or has no PV for, gets `[]` and is not asked again. Progress
 * lives in `media.mal_videos`, so a stopped run continues where it ended.
 */
export async function enrichMalVideos({
  signal,
  limit = Infinity,
}: ImportOptions) {
  const due = await findAnimeWithoutMalVideos(limit);
  const log = logger.child({
    job: "catalog_enrich_mal_videos",
    due: due.length,
  });
  let withVideos = 0;
  let failures = 0;
  for (const [i, { mediaId, malId }] of due.entries()) {
    signal.throwIfAborted();
    try {
      const videos = await fetchMalVideos(malId);
      await setMalVideos(mediaId, videos);
      withVideos += videos.length ? 1 : 0;
      failures = 0;
    } catch (err) {
      if (err instanceof ProviderHttpError && err.status === NOT_FOUND) {
        await setMalVideos(mediaId, []);
        failures = 0;
      } else {
        failures += 1;
        log.warn({ malId, err }, "MAL videos fetch failed");
        if (failures >= MAX_CONSECUTIVE_FAILURES) throw err;
      }
    }
    if ((i + 1) % config.catalog.progressLogEvery === 0)
      log.info({ done: i + 1, withVideos }, "MAL videos progress");
  }
  return { asked: due.length, withVideos };
}

/**
 * Every title releasing or upcoming in our DB (not AniList's filter: a show that just finished must be
 * seen once more). AniList by `id_in`; then MAL per ID, after AniList so the owner's facts land last: every
 * such anime (MAL owns its facts, 03; ~1k a day), and manga only without an AniList ID (~9k with one wait
 * for the 28-day MAL enrich).
 */
export async function refreshReleasing({
  signal,
  limit = Infinity,
}: ImportOptions) {
  const due = { staleBefore: new Date(), statuses: [...ACTIVE], limit };
  const anilist = await findDueIds({ ...due, provider: "anilist" });
  const anilistRun = await startImportRun(
    "anilist",
    "catalog_refresh",
    "catalog_refresh_releasing",
  );
  await importAnilistIds(anilistRun, anilist, signal);
  await finishImportRun(anilistRun);

  const malOnly = [
    ...(await findDueIds({ ...due, provider: "mal", kind: "anime" })),
    ...(await findDueIds({
      ...due,
      provider: "mal",
      kind: "manga",
      withoutProvider: "anilist",
    })),
  ];
  const malRun = await startImportRun(
    "mal",
    "catalog_refresh",
    "catalog_refresh_releasing",
  );
  await importMalIds(malRun, malOnly, signal);
  await finishImportRun(malRun);
  await recomputeBayes();
  return {
    anilistRun,
    anilist: anilist.length,
    malRun,
    malOnly: malOnly.length,
  };
}

/** Finished titles with an AniList ID, oldest fetch first (scores drift). MAL-only ones: enrichMal. */
export async function refreshFinished({
  signal,
  limit = Infinity,
}: ImportOptions) {
  const keys = await findDueIds({
    provider: "anilist",
    staleBefore: daysAgo(config.catalog.refreshFinishedStaleDays),
    statuses: [...DONE],
    limit,
  });
  const runId = await startImportRun(
    "anilist",
    "catalog_refresh",
    "catalog_refresh_finished",
  );
  await importAnilistIds(runId, keys, signal);
  await finishImportRun(runId);
  await recomputeBayes();
  return { runId, fetched: keys.length };
}

/** New upcoming titles: MAL's current and next season, then AniList's NOT_YET_RELEASED list. */
export async function refreshSeasonal({
  signal,
  limit = Infinity,
}: ImportOptions) {
  let records = 0;
  const malRun = await startImportRun(
    "mal",
    "catalog_refresh",
    "catalog_seasonal",
  );
  for (const { year, season } of currentAndNextSeason(new Date())) {
    signal.throwIfAborted();
    const all = await fetchMalSeason(year, season);
    const list = all.records.slice(0, limit - records);
    for (let i = 0; i < list.length; i += config.catalog.upsertBatchSize) {
      const batch = {
        records: list.slice(i, i + config.catalog.upsertBatchSize),
        failed: i === 0 ? all.failed : 0,
      };
      await importBatch(malRun, batch, ownIds(batch));
    }
    records += list.length;
  }
  await finishImportRun(malRun);

  const anilistRun = await startImportRun(
    "anilist",
    "catalog_refresh",
    "catalog_seasonal",
  );
  for (let page = 1; records < limit; page++) {
    signal.throwIfAborted();
    const result = await fetchAnilistPage({ status: "NOT_YET_RELEASED", page });
    await importBatch(anilistRun, result, ownIds(result));
    records += result.records.length;
    if (!result.hasNextPage) break;
    if (page * config.catalog.anilistPageSize >= ANILIST_MAX_ENTRIES) {
      logger.warn(
        { page },
        "AniList upcoming list cut at its 5,000-entry page depth",
      );
      break;
    }
  }
  await finishImportRun(anilistRun);
  await recomputeBayes();
  return { malRun, anilistRun, records };
}
