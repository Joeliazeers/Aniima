import { config } from "@/config";
import { logger } from "@/lib/logger";
import { fetchAnilistMaxId } from "@/server/providers/anilist/client";
import { offlineDbBatches } from "@/server/providers/offline-db/client";
import { badIdGuard, fetchAnilistIds } from "./bad-ids";
import { findUnfinishedRun, finishImportRun, saveRunCursor } from "./repo";
import {
  type ImportOptions,
  importBatch,
  ownIds,
  recomputeBayes,
  startImportRun,
} from "./service";

// One-time seeds (docs/plan/03, "Pipelines"). Running either again is safe: the upsert is hash-gated.

/** offline-DB → anime + cross-IDs. One download of a few minutes, so a failed run is just sent again. */
export async function seedOffline({ signal, limit = Infinity }: ImportOptions) {
  const runId = await startImportRun(
    "offline_db",
    "catalog_seed",
    "catalog_seed_offline",
  );
  let records = 0;
  for await (const batch of offlineDbBatches()) {
    signal.throwIfAborted();
    const take = { ...batch, records: batch.records.slice(0, limit - records) };
    await importBatch(runId, take, []); // a frozen release: nothing to re-fetch later
    records += take.records.length;
    if (records >= limit) break;
  }
  await finishImportRun(runId);
  await recomputeBayes();
  return { runId, records };
}

/**
 * Sweeps AniList IDs 1…max, `anilistPageSize` IDs per request, both kinds at once (AniList refuses
 * pages past 5,000 entries). The last swept ID is the run's cursor: sending the job again resumes the
 * newest unfinished run. A --limit run stops after whole pages and stays resumable.
 */
export async function seedAnilist({ signal, limit = Infinity }: ImportOptions) {
  const resumed = await findUnfinishedRun("anilist", "catalog_seed");
  const runId =
    resumed?.id ??
    (await startImportRun("anilist", "catalog_seed", "catalog_seed_anilist"));
  let lastId = Number.parseInt(resumed?.cursor ?? "0", 10) || 0;
  const maxId = await fetchAnilistMaxId();
  const log = logger.child({ job: "catalog_seed_anilist", runId, maxId });
  log.info({ fromId: lastId + 1, resumed: Boolean(resumed) }, "AniList sweep");

  const guard = badIdGuard();
  let records = 0;
  for (let request = 1; lastId < maxId && records < limit; request++) {
    signal.throwIfAborted();
    const keys = Array.from(
      { length: Math.min(config.catalog.anilistPageSize, maxId - lastId) },
      (_, i) => ({ provider: "anilist" as const, id: lastId + 1 + i }),
    );
    const { batch, bad } = await fetchAnilistIds(keys, guard, signal);
    await importBatch(runId, batch, ownIds(batch), bad);
    lastId = keys.at(-1)?.id ?? lastId;
    // Never past an ID the guard still holds: if an outage follows, the resumed run asks for it again.
    const held = guard.held[0]?.externalId;
    await saveRunCursor(runId, String(held ? held - 1 : lastId));
    records += batch.records.length;
    if (request % config.catalog.progressLogEvery === 0)
      log.info({ lastId, records }, "AniList sweep progress");
  }
  if (lastId >= maxId) {
    await importBatch(runId, { records: [], failed: 0 }, [], guard.release());
    await saveRunCursor(runId, String(lastId));
    await finishImportRun(runId);
  }
  await recomputeBayes();
  return { runId, lastId, maxId, records };
}
