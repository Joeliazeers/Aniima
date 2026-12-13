import { z } from "zod";
import type { UserJobError } from "@/server/db/schema";
import type { ListStatus } from "@/server/list/rules";
import * as repo from "./repo";

// The settings page's view of a user's MAL jobs (docs/plan/09 Phase 4, "user_job status UI").

const MAX_ERRORS_SHOWN = 50;

const perStatus = z.record(z.string(), z.number());
const reportSchema = z.union([
  z.object({ message: z.string() }),
  z.object({
    source: z.enum(["linked", "username", "anilist", "xml"]),
    inserted: z.number(),
    updated: z.number(),
    kept: z.number(),
    failed: z.number(),
    skippedInFile: z.number(),
    perStatus: z.object({ anime: perStatus, manga: perStatus }),
  }),
  z.object({ phase: z.literal("preview") }),
  z.object({
    phase: z.literal("apply"),
    policy: z.enum(["newer_wins", "local_wins"]),
    pushed: z.number(),
    failed: z.number(),
  }),
]);
type JobReport = z.infer<typeof reportSchema>;
export type StatusCounts = Partial<Record<ListStatus, number>>;

export interface JobView {
  id: number;
  kind: "mal_import" | "mal_sync";
  /** Whose list an import read (both providers share the mal_import kind). */
  site: "MyAnimeList" | "AniList";
  state: "queued" | "running" | "succeeded" | "failed" | "partial";
  total: number;
  done: number;
  errors: UserJobError[];
  errorCount: number;
  report: JobReport | null;
  createdAt: Date;
  finishedAt: Date | null;
}

async function view(
  userId: string,
  kind: JobView["kind"],
): Promise<JobView | null> {
  const job = await repo.latestUserJob(userId, kind);
  if (!job) return null;
  return {
    id: job.id,
    kind,
    site:
      z.object({ source: z.string() }).safeParse(job.params).data?.source ===
      "anilist"
        ? "AniList"
        : "MyAnimeList",
    state: job.state,
    total: job.total,
    done: job.done,
    errors: job.errors.slice(0, MAX_ERRORS_SHOWN),
    errorCount: job.errors.length,
    report: reportSchema.safeParse(job.report).data ?? null,
    createdAt: job.createdAt,
    finishedAt: job.finishedAt,
  };
}

/** The newest import and sync, newest first; `active` while either is queued or running. */
export async function malJobs(userId: string) {
  const jobs = (
    await Promise.all([view(userId, "mal_import"), view(userId, "mal_sync")])
  )
    .filter((j): j is JobView => j !== null)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return {
    jobs,
    active: jobs.some((j) => j.state === "queued" || j.state === "running"),
  };
}
