import { config } from "@/config";
import { logger } from "@/lib/logger";
import { queueDepths, retryJob, USER_QUEUES } from "@/server/jobs/queue";
import * as repo from "./repo";

// Admin panel rules (docs/plan/04 §4.2). Callers are actions that already passed requireAdmin().

export type { AuditEntity, AuditRow } from "./repo";

const MEDIA_KINDS = ["anime", "manga"] as const;

/** The dashboard: catalog counts, queue depths, recent import runs, failed jobs. */
export async function dashboard() {
  const [counts, queues, imports, failed] = await Promise.all([
    repo.catalogCounts(),
    queueDepths(),
    repo.recentImportRuns(),
    repo.failedJobs(),
  ]);
  const [all, custom] = counts;
  const byKind = MEDIA_KINDS.map((kind) => {
    // Public = all − custom. A title the provider gave no release status counts under "none".
    const perStatus: Record<string, number> = {};
    const add = (rows: typeof all, sign: number) => {
      for (const row of rows.filter((r) => r.kind === kind)) {
        const status = row.status ?? "none";
        perStatus[status] = (perStatus[status] ?? 0) + sign * row.n;
      }
    };
    add(all, 1);
    add(custom, -1);
    return {
      kind,
      perStatus,
      custom: custom
        .filter((r) => r.kind === kind)
        .reduce((sum, r) => sum + r.n, 0),
    };
  });
  return {
    counts: byKind,
    queues,
    imports,
    failed: failed.map((job) => ({
      ...job,
      retryable: !(USER_QUEUES as readonly string[]).includes(job.name),
    })),
  };
}

export type RetryResult = { ok: true } | { ok: false; error: "not_found" };

/** A failed catalog/maintenance job back into its queue. User jobs are the user's to repeat. */
export async function retryFailedJob(
  actorId: string,
  id: string,
): Promise<RetryResult> {
  const job = await repo.findFailedJob(id);
  if (!job || (USER_QUEUES as readonly string[]).includes(job.name))
    return { ok: false, error: "not_found" };
  await retryJob(job.name, id);
  await repo.insertAudit({
    actorId,
    action: "retry",
    entity: "job",
    entityId: `${job.name}/${id}`,
    diff: { state: ["failed", "retry"] },
  });
  logger.info({ actorId, job: job.name, id }, "admin retried a failed job");
  return { ok: true };
}

/** One page of the audit log, newest first; `next` is the cursor for the following page. */
export async function auditLogPage(query: {
  entity?: repo.AuditEntity;
  before?: number;
}) {
  const rows = await repo.auditPage(query);
  const more = rows.length > config.admin.pageSize;
  const page = more ? rows.slice(0, -1) : rows;
  return { rows: page, next: more ? page.at(-1)?.id : undefined };
}
