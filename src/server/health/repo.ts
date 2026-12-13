import { sql } from "drizzle-orm";
import { config } from "@/config";
import { db } from "@/server/db/client";

export async function pingDb(): Promise<void> {
  await db().execute(sql`select 1`);
}

/**
 * A job pg-boss should have started `queueLagMinutes` ago. Queues are exclusive (one job queued or
 * active), so a job never waits behind another: an overdue one means no worker is fetching. Before the
 * worker's first start there is no pgboss schema, and nothing waits.
 */
export async function queueStalled(): Promise<boolean> {
  const [schema] = await db().execute<{ exists: boolean }>(
    sql`SELECT to_regclass('pgboss.job') IS NOT NULL AS exists`,
  );
  if (!schema?.exists) return false;
  const [row] = await db().execute<{ stalled: boolean }>(sql`
    SELECT EXISTS (
      SELECT 1 FROM pgboss.job
      WHERE state IN ('created', 'retry')
        AND start_after < now() - make_interval(mins => ${config.health.queueLagMinutes})
    ) AS stalled`);
  return row?.stalled ?? false;
}
