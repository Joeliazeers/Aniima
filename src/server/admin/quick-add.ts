import { z } from "zod";
import { logger } from "@/lib/logger";
import { importBatch, startImportRun } from "@/server/catalog/service";
import { finishImportRun } from "@/server/catalog/repo";
import { sendUserJob } from "@/server/jobs/queue";
import * as jobs from "@/server/mal/repo";
import { fetchAnilistPage } from "@/server/providers/anilist/client";
import { isBadIdError } from "@/server/providers/fetch";
import { fetchMalMedia } from "@/server/providers/mal/client";
import type { NormalizedMedia } from "@/server/providers/types";
import type { MediaRef } from "./media-ref";
import * as repo from "./repo";

// Admin → Quick add (04 §4.2, DESIGN.md "Admin"): web queues a catalog_quick_add user_job, the worker
// fetches the one title (providers are worker-only, through the limiter) and stores the normalized record
// as the job's report; web shows it, and Save imports exactly that record like any refresh would.

const refSchema = z.object({
  provider: z.enum(["anilist", "mal"]),
  kind: z.enum(["anime", "manga"]),
  id: z.number().int().positive(),
});

type FetchError = "not_found" | "unavailable" | "unreadable";
// Our own worker wrote the record (already Zod-parsed from the provider); this only checks its shape.
const recordShape = z.custom<NormalizedMedia>(
  (v) =>
    typeof v === "object" &&
    v !== null &&
    "provider" in v &&
    "externalIds" in v &&
    "fields" in v,
);
const reportSchema = z.union([
  z.object({ record: recordShape, savedMediaId: z.number().optional() }),
  z.object({ error: z.enum(["not_found", "unavailable", "unreadable"]) }),
]);

export type StartQuickAddResult =
  | { ok: true }
  | { ok: false; error: "busy" | "unavailable" }
  | { ok: false; error: "exists"; media: Existing };
type Existing = { id: number; kind: "anime" | "manga"; title: string };

const ownKey = (ref: MediaRef) => ({
  provider: ref.provider,
  kind: ref.kind,
  id: ref.id,
});

/** Web: a title the catalog already has is answered at once; anything else becomes a worker job. */
export async function startQuickAdd(
  adminId: string,
  ref: MediaRef,
): Promise<StartQuickAddResult> {
  const [existing] = await repo.findMediaByExternalIds([ownKey(ref)]);
  if (existing) return { ok: false, error: "exists", media: existing };
  const jobId = await jobs.createUserJob(adminId, "catalog_quick_add", ref);
  if (jobId === null) return { ok: false, error: "busy" };
  try {
    await sendUserJob("catalog_quick_add", jobId);
    return { ok: true };
  } catch (err) {
    logger.error({ adminId, jobId, err }, "could not queue catalog_quick_add");
    await jobs.deleteUserJob(jobId);
    return { ok: false, error: "unavailable" };
  }
}

/** Worker: fetch one title. Never throws for a provider's answer; the job row says what happened. */
export async function runQuickAdd(userJobId: number, signal: AbortSignal) {
  const job = await jobs.claimUserJob(userJobId);
  if (!job) return { skipped: true };
  const log = logger.child({ userJobId, params: job.params });
  let report: { record: NormalizedMedia } | { error: FetchError };
  try {
    const ref = refSchema.parse(job.params);
    signal.throwIfAborted();
    const batch =
      ref.provider === "anilist"
        ? await fetchAnilistPage({ ids: [ref.id] })
        : await fetchMalMedia(ref.kind, ref.id);
    // AniList IDs are unique across kinds, so its answer may correct a bare ID's kind.
    const record = batch.records.find((r) =>
      r.externalIds.some((e) => e.provider === ref.provider && e.id === ref.id),
    );
    report = record
      ? { record }
      : { error: batch.failed ? "unreadable" : "not_found" };
  } catch (err) {
    report = { error: isBadIdError(err) ? "not_found" : "unavailable" };
    log.warn({ err }, "quick add fetch failed");
  }
  await jobs.finishUserJob(userJobId, {
    state: "record" in report ? "succeeded" : "failed",
    errors: [],
    report,
  });
  return "record" in report ? { fetched: true } : report;
}

export interface QuickAddView {
  jobId: number;
  ref: MediaRef | null;
  state: "queued" | "running" | "succeeded" | "failed" | "partial";
  record: NormalizedMedia | null;
  error: FetchError | null;
  savedMediaId: number | null;
  /** Media the record's IDs already point to: one = in the catalog, two or more = an ID conflict. */
  matches: Existing[];
}

/** The admin's newest quick add, with what the catalog holds for its IDs right now. */
export async function quickAddView(
  adminId: string,
): Promise<QuickAddView | null> {
  const job = await jobs.latestUserJob(adminId, "catalog_quick_add");
  if (!job) return null;
  const report = reportSchema.safeParse(job.report).data;
  const record = report && "record" in report ? report.record : null;
  const savedMediaId =
    report && "record" in report ? (report.savedMediaId ?? null) : null;
  return {
    jobId: job.id,
    ref: refSchema.safeParse(job.params).data ?? null,
    state: job.state,
    record,
    error: report && "error" in report ? report.error : null,
    savedMediaId,
    matches:
      record && savedMediaId === null
        ? await repo.findMediaByExternalIds(record.externalIds)
        : [],
  };
}

export type SaveQuickAddResult =
  | { ok: true; mediaId: number }
  | { ok: false; error: "gone" | "exists" | "conflict" | "rejected" };

/** Web: import the fetched record (identity resolution, hash, fetched_at) and audit it. */
export async function saveQuickAdd(
  adminId: string,
  jobId: number,
): Promise<SaveQuickAddResult> {
  const view = await quickAddView(adminId);
  if (view?.jobId !== jobId || !view.record || view.savedMediaId !== null)
    return { ok: false, error: "gone" };
  if (view.matches.length)
    return {
      ok: false,
      error: view.matches.length > 1 ? "conflict" : "exists",
    };
  const record = view.record;
  const own = record.externalIds.filter((e) => e.provider === record.provider);
  const runId = await startImportRun(
    record.provider,
    "catalog_refresh",
    "admin_quick_add",
  );
  await importBatch(runId, { records: [record], failed: 0 }, own);
  await finishImportRun(runId);
  const [saved] = await repo.findMediaByExternalIds(own);
  if (!saved) return { ok: false, error: "rejected" }; // its error is in import_run.notes
  await repo.insertAudit({
    actorId: adminId,
    action: "create",
    entity: "media",
    entityId: String(saved.id),
    diff: {
      source: [null, `${record.provider} ${String(own[0]?.id)}`],
      title: [null, saved.title],
    },
  });
  await jobs.finishUserJob(jobId, {
    state: "succeeded",
    errors: [],
    report: { record, savedMediaId: saved.id },
  });
  logger.info({ adminId, mediaId: saved.id, runId }, "quick add saved");
  return { ok: true, mediaId: saved.id };
}
