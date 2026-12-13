import { PgBoss } from "pg-boss";
import { workerEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { closeDb } from "@/server/db/client";
import { jobDefinition, parseJobCommand } from "./jobs";

// pnpm worker:run <job> [--limit N]   runs a job inline (local testing).
// node dist/src/worker/cli.js send <job> [--limit N]   queues it for the running worker (server).

async function main() {
  const { command, name, data } = parseJobCommand(process.argv.slice(2));
  const { DATABASE_URL, NODE_ENV } = workerEnv();

  if (command === "send") {
    // A client only: cron and maintenance belong to the running worker.
    const boss = new PgBoss({
      connectionString: DATABASE_URL,
      max: 1,
      schedule: false,
      supervise: false,
    });
    await boss.start();
    const id = await boss.send(name, data);
    await boss.stop({ graceful: false });
    // `exclusive` queues refuse a second job while one is queued or active.
    logger.info(
      { job: name, id },
      id ? "job queued" : "job already queued or running: not sent",
    );
    return;
  }

  const job = jobDefinition(name);
  if (job.importer && data.limit === undefined && NODE_ENV !== "production")
    throw new Error(
      `${name} calls providers: pass --limit N (importers never run full-scale against the dev DB)`,
    );
  const abort = new AbortController();
  process.once("SIGINT", () => {
    abort.abort();
  });
  const result = await job.run({ ...data, signal: abort.signal });
  logger.info({ job: name, result }, "job finished");
}

main()
  .catch((err: unknown) => {
    logger.error({ err }, err instanceof Error ? err.message : "job failed");
    process.exitCode = 1;
  })
  .finally(closeDb);
