import { PgBoss } from "pg-boss";
import { config } from "@/config";
import { malEnv, workerEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { closeDb, setPoolMax } from "@/server/db/client";
import { failOrphanedJobs } from "@/server/mal/import";
import { jobData, jobDefinition, jobNames } from "./jobs";

// pg-boss bootstrap (docs/plan/03, "Pipelines"): one exclusive queue, worker and schedule per job.

const shutdown = new AbortController();

async function main() {
  const { DATABASE_URL } = workerEnv();
  malEnv(); // the MAL app and token key: a bad value fails the boot, not the first import
  setPoolMax(config.db.workerPoolMax);
  const boss = new PgBoss({
    connectionString: DATABASE_URL,
    max: config.worker.bossPoolMax,
    application_name: "animangalist-worker",
  });
  boss.on("error", (err) => {
    logger.error({ err }, "pg-boss error");
  });
  await boss.start();

  for (const name of jobNames) {
    const job = jobDefinition(name);
    // create_queue is a plain INSERT, and a queue's policy cannot change after creation.
    if (await boss.getQueue(name))
      await boss.updateQueue(name, {
        ...config.worker.queue,
        ...(job.perUser && { retryLimit: 0 }),
      });
    else
      await boss.createQueue(name, {
        policy: job.perUser ? "standard" : "exclusive",
        ...config.worker.queue,
        ...(job.perUser && { retryLimit: 0 }),
      });
    await boss.work(name, async ([item]) => {
      if (!item) return;
      const log = logger.child({ job: name, jobId: item.id });
      const started = Date.now();
      log.info({ data: item.data }, "job started");
      const result = await job.run({
        ...jobData.parse(item.data ?? {}),
        signal: AbortSignal.any([item.signal, shutdown.signal]),
      });
      log.info({ result, ms: Date.now() - started }, "job finished");
    });
    if (job.cron)
      await boss.schedule(name, job.cron, null, { tz: config.timezone });
    else await boss.unschedule(name);
  }
  const orphaned = await failOrphanedJobs();
  if (orphaned)
    logger.warn(
      { orphaned },
      "user jobs left running by a dead worker marked failed",
    );
  logger.info({ jobs: jobNames }, "worker ready");

  const stop = async (signal: NodeJS.Signals) => {
    logger.info({ signal }, "worker stopping");
    // Jobs stop at their next page; an interrupted one fails into retry and resumes from its import_run.
    shutdown.abort();
    await boss.stop({ graceful: true, timeout: config.worker.stopTimeoutMs });
    await closeDb();
  };
  for (const signal of ["SIGTERM", "SIGINT"] as const)
    process.once(signal, (received) => {
      stop(received).catch((err: unknown) => {
        logger.error({ err }, "worker stop failed");
        process.exitCode = 1;
      });
    });
}

main().catch((err: unknown) => {
  logger.fatal({ err }, "worker failed to start");
  process.exit(1);
});
