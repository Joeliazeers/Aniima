import { z } from "zod";
import { config } from "@/config";
import { logger } from "@/lib/logger";
import type { UserJobError } from "@/server/db/schema";
import { sendUserJob } from "@/server/jobs/queue";
import { isBadIdError } from "@/server/providers/fetch";
import {
  fetchMalUserList,
  updateMalListStatus,
} from "@/server/providers/mal/user-list";
import type { MediaKind } from "@/server/providers/types";
import { MalReauthError, withMalToken } from "./link";
import * as repo from "./repo";
import {
  computeDiff,
  toMalUpdate,
  toPush,
  type ConflictPolicy,
  type SyncDiff,
} from "./sync-diff";

// Sync to MAL (docs/plan/03, "Sync button"): a dry-run preview job, then an apply job with the user's
// conflict policy. The apply re-reads MAL and diffs again, so it never pushes over a newer change made
// on MAL since the preview (unless the user chose "local always wins").

const KINDS: readonly MediaKind[] = ["anime", "manga"];
const EXAMPLES = 5;

const paramsSchema = z.discriminatedUnion("phase", [
  z.object({ phase: z.literal("preview") }),
  z.object({
    phase: z.literal("apply"),
    policy: z.enum(["newer_wins", "local_wins"]),
  }),
]);
export type SyncParams = z.infer<typeof paramsSchema>;

export type SyncStartResult =
  { ok: true } | { ok: false; error: "busy" | "not_linked" | "unavailable" };

export async function startSync(
  userId: string,
  params: SyncParams,
): Promise<SyncStartResult> {
  const link = await repo.findLink(userId);
  if (!link || link.reauthRequiredAt) return { ok: false, error: "not_linked" };
  const jobId = await repo.createUserJob(userId, "mal_sync", params);
  if (jobId === null) return { ok: false, error: "busy" };
  try {
    await sendUserJob("mal_sync", jobId);
    return { ok: true };
  } catch (err) {
    logger.error({ userId, jobId, err }, "could not queue mal_sync");
    await repo.deleteUserJob(jobId);
    return { ok: false, error: "unavailable" };
  }
}

async function diffWithMal(userId: string): Promise<SyncDiff> {
  const locals = await repo.findSyncEntries(userId);
  const remotes = await withMalToken(userId, async (accessToken) =>
    (
      await Promise.all(
        KINDS.map((kind) => fetchMalUserList(kind, { accessToken })),
      )
    ).flat(),
  );
  return computeDiff(locals, remotes);
}

const titles = (entries: { title: string }[]) =>
  entries.slice(0, EXAMPLES).map((e) => e.title);

/** Worker: one preview or apply. Never throws for a user's problem; the job row says what happened. */
export async function runSync(userJobId: number, signal: AbortSignal) {
  const job = await repo.claimUserJob(userJobId);
  if (!job) return { skipped: true };
  const log = logger.child({ userJobId, userId: job.userId });
  try {
    const params = paramsSchema.parse(job.params);
    const diff = await diffWithMal(job.userId);
    const counts = {
      add: diff.add.length,
      update: diff.update.length,
      conflict: diff.conflict.length,
      skipped: diff.skipped,
      unchanged: diff.unchanged,
    };
    if (params.phase === "preview") {
      const report = {
        phase: "preview",
        counts,
        examples: {
          add: titles(diff.add),
          update: titles(diff.update),
          conflict: titles(diff.conflict),
        },
      };
      await repo.finishUserJob(userJobId, {
        state: "succeeded",
        errors: [],
        report,
      });
      return report;
    }

    const push = toPush(diff, params.policy);
    await repo.setJobProgress(userJobId, { total: push.length, done: 0 });
    const errors: UserJobError[] = [];
    for (const [i, local] of push.entries()) {
      signal.throwIfAborted();
      const malId = local.malId ?? 0; // toPush never holds an entry without a MAL ID
      try {
        await withMalToken(job.userId, (token) =>
          updateMalListStatus(
            local.kind,
            malId,
            token,
            toMalUpdate(local.kind, local.entry),
          ),
        );
        await repo.markSynced(job.userId, local.mediaId);
      } catch (err) {
        // A refused title is that entry's problem; anything else (re-auth, an outage) stops the sync.
        if (!isBadIdError(err)) throw err;
        errors.push({
          kind: local.kind,
          malId,
          title: local.title,
          error: err.message,
        });
      }
      if ((i + 1) % config.mal.syncProgressEvery === 0 || i + 1 === push.length)
        await repo.setJobProgress(userJobId, { done: i + 1 });
    }
    const report = {
      phase: "apply",
      policy: params.policy,
      counts,
      pushed: push.length - errors.length,
      failed: errors.length,
    };
    await repo.finishUserJob(userJobId, {
      state: errors.length ? "partial" : "succeeded",
      errors,
      report,
    });
    await repo.stampLink(job.userId, "lastSyncAt");
    log.info(report, "MAL sync finished");
    return report;
  } catch (err) {
    log.error({ err }, "MAL sync failed");
    await repo.finishUserJob(userJobId, {
      state: "failed",
      errors: [],
      report: {
        message:
          err instanceof MalReauthError
            ? "MyAnimeList asks you to link your account again."
            : "MyAnimeList didn't answer. Entries sent before the error are synced; start the sync again for the rest.",
      },
    });
    return { failed: true };
  }
}

const previewReport = z.object({
  phase: z.literal("preview"),
  counts: z.object({
    add: z.number(),
    update: z.number(),
    conflict: z.number(),
    skipped: z.number(),
    unchanged: z.number(),
  }),
  examples: z.object({
    add: z.array(z.string()),
    update: z.array(z.string()),
    conflict: z.array(z.string()),
  }),
});

/** For the settings page: is a sync job queued or running, and the newest finished preview's diff. */
export async function syncView(userId: string) {
  const job = await repo.latestUserJob(userId, "mal_sync");
  const preview =
    job?.state === "succeeded"
      ? previewReport.safeParse(job.report).data
      : undefined;
  return {
    running: job?.state === "queued" || job?.state === "running",
    preview: preview
      ? { counts: preview.counts, examples: preview.examples }
      : null,
  };
}

export type { ConflictPolicy };
