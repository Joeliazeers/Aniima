import { parseArgs } from "node:util";
import { z } from "zod";
import { config } from "@/config";
import {
  enrichMal,
  enrichMalVideos,
  refreshFinished,
  refreshReleasing,
  refreshSeasonal,
} from "@/server/catalog/refresh";
import { seedAnilist, seedOffline } from "@/server/catalog/seed";
import { runQuickAdd } from "@/server/admin/quick-add";
import { recomputeBayes } from "@/server/catalog/service";
import { runImport } from "@/server/mal/import";
import { runSync } from "@/server/mal/sync";
import { pruneRecBatches } from "@/server/recs/prune";

// Every pg-boss job (docs/plan/03, "Pipelines"). Handlers stay thin: parse data, call one service.

export const jobData = z.strictObject({
  /** Stop after about this many records (whole pages): local testing (`--limit 200`), not prod. */
  limit: z.number().int().positive().optional(),
  /** User jobs (mal_import, mal_sync, catalog_quick_add): the user_job row holding their input and status. */
  userJobId: z.number().int().positive().optional(),
});
type JobData = z.infer<typeof jobData>;

interface JobContext extends JobData {
  /** Aborted on shutdown or a lost claim: long jobs stop at the next page and resume from import_run. */
  signal: AbortSignal;
}

interface JobDefinition {
  run(ctx: JobContext): Promise<unknown>;
  /** Cron in config.timezone; none = manual only (`send`). */
  cron?: string;
  /** Calls providers, so a local inline run must pass --limit (importers never run full-scale on dev). */
  importer?: true;
  /**
   * A user's job, sent by web: many users' jobs may queue (the user_job index allows one per user), and a
   * failure is reported on the user_job row instead of retried (the user presses the button again).
   */
  perUser?: true;
}

const userJob =
  (run: (userJobId: number, signal: AbortSignal) => Promise<unknown>) =>
  ({ userJobId, signal }: JobContext) => {
    if (userJobId === undefined)
      throw new Error("a user job needs data.userJobId");
    return run(userJobId, signal);
  };

const jobs = {
  catalog_seed_offline: { run: seedOffline, importer: true },
  catalog_seed_anilist: { run: seedAnilist, importer: true },
  catalog_enrich_mal: {
    run: enrichMal,
    cron: config.worker.cron.catalog_enrich_mal,
    importer: true,
  },
  // Manual backfill (`send`): PVs for every anime MAL was never asked about, ~1 request per title.
  catalog_enrich_mal_videos: { run: enrichMalVideos, importer: true },
  catalog_refresh_releasing: {
    run: refreshReleasing,
    cron: config.worker.cron.catalog_refresh_releasing,
    importer: true,
  },
  catalog_refresh_finished: {
    run: refreshFinished,
    cron: config.worker.cron.catalog_refresh_finished,
    importer: true,
  },
  catalog_seasonal: {
    run: refreshSeasonal,
    cron: config.worker.cron.catalog_seasonal,
    importer: true,
  },
  recompute_bayes: { run: () => recomputeBayes() },
  recs_prune: {
    run: () => pruneRecBatches(),
    cron: config.worker.cron.recs_prune,
  },
  mal_import: { run: userJob(runImport), perUser: true },
  mal_sync: { run: userJob(runSync), perUser: true },
  catalog_quick_add: { run: userJob(runQuickAdd), perUser: true },
} satisfies Record<string, JobDefinition>;

export type JobName = keyof typeof jobs;
export const jobNames = Object.keys(jobs) as JobName[];
export const jobDefinition = (name: JobName): JobDefinition => jobs[name];

const USAGE =
  "usage: cli <run|send> <job> [--limit N]\n  jobs: " + jobNames.join(", ");

/** `run <job> [--limit N]` (inline) or `send <job> [--limit N]` (queue it for the running worker). */
export function parseJobCommand(args: string[]) {
  const { positionals, values } = parseArgs({
    args,
    allowPositionals: true,
    options: { limit: { type: "string" } },
  });
  const [command, name, ...rest] = positionals;
  if (
    (command !== "run" && command !== "send") ||
    !name ||
    !Object.hasOwn(jobs, name) ||
    rest.length
  )
    throw new Error(USAGE);
  return {
    command,
    name: name as JobName,
    data: jobData.parse({
      limit: values.limit === undefined ? undefined : Number(values.limit),
    }),
  };
}
