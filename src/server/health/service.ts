import { config } from "@/config";
import { logger } from "@/lib/logger";
import { pingDb, queueStalled } from "./repo";

/** `serving`: the database answers, so pages render even when the worker is behind (the desktop shell's gate). */
export type Health = { ok: boolean; serving: boolean };

/** docs/plan/08 Observability: the database answers and the worker is draining its queues. */
export async function checkHealth(): Promise<Health> {
  try {
    await pingDb();
  } catch (err) {
    logger.error({ err }, "health check: database unreachable");
    return { ok: false, serving: false };
  }
  try {
    if (!(await queueStalled())) return { ok: true, serving: true };
    logger.error(
      { queueLagMinutes: config.health.queueLagMinutes },
      "health check: a job is overdue, is the worker running?",
    );
  } catch (err) {
    logger.error({ err }, "health check: queue lag query failed");
  }
  return { ok: false, serving: true };
}
