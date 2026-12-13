import { PgBoss } from "pg-boss";
import { env } from "@/lib/env";

// Web's side of pg-boss (docs/plan/01: web enqueues, the worker runs): send, retry and read counts. The
// worker creates the queues and runs maintenance; this instance never migrates, supervises or schedules.

let boss: Promise<PgBoss> | undefined;

async function start() {
  const instance = new PgBoss({
    connectionString: env().DATABASE_URL,
    max: 1,
    application_name: "animangalist-web",
    migrate: false,
    createSchema: false,
    supervise: false,
    schedule: false,
  });
  await instance.start();
  return instance;
}

const client = () => (boss ??= start());

/** Queues whose jobs report on a user_job row and never retry: a failure is the user's to repeat. */
export const USER_QUEUES = [
  "mal_import",
  "mal_sync",
  "catalog_quick_add",
] as const;

/** Queues a user job for the worker. Throws when the queue doesn't exist yet (the worker never booted). */
export async function sendUserJob(
  name: (typeof USER_QUEUES)[number],
  userJobId: number,
) {
  const id = await (await client()).send(name, { userJobId });
  if (!id) throw new Error(`pg-boss refused the ${name} job`);
}

/** Admin → Jobs: queues a catalog job for the worker. False = one is already queued or running. */
export async function sendCatalogJob(name: string) {
  return (await (await client()).send(name, {})) !== null;
}

/** Admin → Dashboard: a failed job back into its queue with the same data. */
export async function retryJob(name: string, id: string) {
  await (await client()).retry(name, id);
}

/** Admin → Dashboard: jobs waiting, running and failed per queue (pg-boss's monitor keeps the counts). */
export async function queueDepths() {
  const queues = await (await client()).getQueues();
  return queues
    .filter(({ name }) => !name.startsWith("__pgboss__")) // pg-boss's own housekeeping queues
    .map(({ name, readyCount, activeCount, failedCount }) => ({
      name,
      ready: readyCount,
      active: activeCount,
      failed: failedCount,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
