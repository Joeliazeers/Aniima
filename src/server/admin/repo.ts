import { and, desc, eq, lt, ne, or, sql, type SQL } from "drizzle-orm";
import { config } from "@/config";
import { db } from "@/server/db/client";
import {
  type AuditDiff,
  auditLog,
  importRun,
  media,
  mediaExternalId,
  user,
} from "@/server/db/schema";
import type { ExternalId } from "@/server/providers/types";

// Admin panel reads and the audit trail (docs/plan/04 §4.2, DESIGN.md "Admin").

/** The pool or a transaction: both can insert. */
type Executor = Pick<ReturnType<typeof db>, "insert">;
export type AuditEntity = (typeof auditLog.entity.enumValues)[number];
type AuditAction = (typeof auditLog.action.enumValues)[number];

export interface AuditEntry {
  actorId: string;
  action: AuditAction;
  entity: AuditEntity;
  entityId: string;
  diff?: AuditDiff;
}

/** Pass the mutation's transaction, so the change and its audit line commit together. */
export async function insertAudit(entry: AuditEntry, q: Executor = db()) {
  await q.insert(auditLog).values(entry);
}

// Types, not interfaces: execute<T> needs an index-signature-compatible row.
export type AuditRow = {
  id: number;
  at: Date;
  actor: string | null;
  action: AuditAction;
  entity: AuditEntity;
  entityId: string;
  /** The media's title or the user's @name while the row still exists. */
  label: string | null;
  diff: AuditDiff;
};

/** Newest first, `pageSize + 1` rows (the extra one says a next page exists). Keyset on id. */
export async function auditPage(query: {
  entity?: AuditEntity;
  before?: number;
}): Promise<AuditRow[]> {
  const conditions: SQL[] = [];
  if (query.entity) conditions.push(eq(auditLog.entity, query.entity));
  if (query.before !== undefined)
    conditions.push(lt(auditLog.id, query.before));
  // Raw rows: postgres-js returns bigint and timestamptz as strings.
  const rows = await db().execute<
    Omit<AuditRow, "id" | "at"> & { id: string; at: string }
  >(sql`
    SELECT audit_log.id, audit_log.at, actor.username AS actor, audit_log.action, audit_log.entity, audit_log.entity_id AS "entityId", audit_log.diff,
           CASE audit_log.entity WHEN 'media' THEN m.title_romaji
                         WHEN 'user' THEN '@' || target.username END AS label
    FROM ${auditLog}
    LEFT JOIN ${user} actor ON actor.id = audit_log.actor_id
    -- CASE keeps the cast away from user and job ids.
    LEFT JOIN ${media} m ON m.id = CASE WHEN audit_log.entity = 'media' THEN audit_log.entity_id::bigint END
    LEFT JOIN ${user} target ON audit_log.entity = 'user' AND target.id = audit_log.entity_id
    ${conditions.length ? sql`WHERE ${and(...conditions)}` : sql``}
    ORDER BY audit_log.id DESC
    LIMIT ${config.admin.pageSize + 1}`);
  return rows.map((r) => ({ ...r, id: Number(r.id), at: new Date(r.at) }));
}

/**
 * Media per kind and release status: all of it (index-only on media_kind_status_idx) and the private
 * custom entries alone (media_private_owner_idx). One GROUP BY with visibility seq-scans the table, ~15×
 * slower (EXPLAIN in the Phase 7 dashboard commit).
 */
export function catalogCounts() {
  const counts = (where?: SQL) =>
    db()
      .select({
        kind: media.kind,
        status: media.status,
        n: sql<number>`count(*)::int`,
      })
      .from(media)
      .where(where)
      .groupBy(media.kind, media.status);
  return Promise.all([counts(), counts(eq(media.visibility, "private"))]);
}

export function recentImportRuns() {
  return db()
    .select()
    .from(importRun)
    .orderBy(desc(importRun.id))
    .limit(config.admin.recentImports);
}

export type FailedJob = {
  id: string;
  name: string;
  failedAt: Date;
  error: string | null;
};

/** pg-boss jobs that failed for good in the window (pg-boss keeps them until its retention deletes them). */
export async function failedJobs(): Promise<FailedJob[]> {
  const rows = await db().execute<
    Omit<FailedJob, "failedAt"> & { failedAt: string }
  >(sql`
    SELECT id, name, completed_on AS "failedAt", output->>'message' AS error
    FROM pgboss.job
    WHERE state = 'failed' AND completed_on > now() - make_interval(days => ${config.admin.failedJobsDays})
    ORDER BY completed_on DESC
    LIMIT ${config.admin.failedJobsShown}`);
  return rows.map((r) => ({ ...r, failedAt: new Date(r.failedAt) }));
}

export async function findFailedJob(id: string) {
  const [row] = await db().execute<{ name: string }>(
    sql`SELECT name FROM pgboss.job WHERE id = ${id} AND state = 'failed'`,
  );
  return row ?? null;
}

/** The media these external IDs already point to (offline-DB slot rows excluded, as in identity resolution). */
export async function findMediaByExternalIds(keys: ExternalId[]) {
  if (!keys.length) return [];
  return db()
    .selectDistinct({
      id: media.id,
      kind: media.kind,
      title: media.titleRomaji,
    })
    .from(mediaExternalId)
    .innerJoin(media, eq(media.id, mediaExternalId.mediaId))
    .where(
      and(
        ne(mediaExternalId.provider, "offline_db"),
        or(
          ...keys.map((k) =>
            and(
              eq(mediaExternalId.provider, k.provider),
              eq(mediaExternalId.kind, k.kind),
              eq(mediaExternalId.externalId, k.id),
            ),
          ),
        ),
      ),
    );
}
