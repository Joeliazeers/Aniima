import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/server/db/client";
import {
  listEntry,
  malLink,
  media,
  mediaExternalId,
  userJob,
  type UserJobError,
} from "@/server/db/schema";
import type { EntryFields } from "@/server/list/rules";
import type { MediaKind } from "@/server/providers/types";
import type { ImportDecision } from "./merge";

export interface StoredLink {
  malUserId: number;
  malUsername: string;
  accessTokenEnc: Buffer;
  refreshTokenEnc: Buffer;
  expiresAt: Date;
}

/** Links (or re-links) the account; a fresh link clears any "needs re-auth". */
export async function saveLink(userId: string, link: StoredLink) {
  await db()
    .insert(malLink)
    .values({ userId, ...link })
    .onConflictDoUpdate({
      target: malLink.userId,
      set: { ...link, reauthRequiredAt: null },
    });
}

export async function findLink(userId: string) {
  const [row] = await db()
    .select()
    .from(malLink)
    .where(eq(malLink.userId, userId));
  return row ?? null;
}

export async function saveTokens(
  userId: string,
  tokens: Pick<StoredLink, "accessTokenEnc" | "refreshTokenEnc" | "expiresAt">,
) {
  await db().update(malLink).set(tokens).where(eq(malLink.userId, userId));
}

export async function markReauthRequired(userId: string) {
  await db()
    .update(malLink)
    .set({ reauthRequiredAt: sql`now()` })
    .where(eq(malLink.userId, userId));
}

export async function deleteLink(userId: string) {
  await db().delete(malLink).where(eq(malLink.userId, userId));
}

// ---- user_job ----

export type JobKind = "mal_import" | "mal_sync" | "catalog_quick_add";
export type JobState = (typeof userJob.state.enumValues)[number];

/** A new queued job, or null when one of this kind is already queued or running (the partial index). */
export async function createUserJob(
  userId: string,
  kind: JobKind,
  params: unknown,
) {
  const [row] = await db()
    .insert(userJob)
    .values({ userId, kind, params })
    .onConflictDoNothing()
    .returning({ id: userJob.id });
  return row?.id ?? null;
}

export async function deleteUserJob(id: number) {
  await db().delete(userJob).where(eq(userJob.id, id));
}

/** queued -> running; null if the job is gone or already claimed (a duplicate delivery). */
export async function claimUserJob(id: number) {
  const [row] = await db()
    .update(userJob)
    .set({ state: "running" })
    .where(and(eq(userJob.id, id), eq(userJob.state, "queued")))
    .returning({
      userId: userJob.userId,
      kind: userJob.kind,
      params: userJob.params,
    });
  return row ?? null;
}

export async function setJobProgress(
  id: number,
  progress: { total?: number; done?: number },
) {
  await db().update(userJob).set(progress).where(eq(userJob.id, id));
}

export async function finishUserJob(
  id: number,
  outcome: { state: JobState; errors: UserJobError[]; report: unknown },
) {
  await db()
    .update(userJob)
    .set({ ...outcome, finishedAt: sql`now()` })
    .where(eq(userJob.id, id));
}

/** At worker boot: a job still `running` belongs to a worker that died (one worker, no retries). */
export async function failOrphanedJobs() {
  const rows = await db()
    .update(userJob)
    .set({
      state: "failed",
      finishedAt: sql`now()`,
      report: {
        message: "The worker restarted during this job. Start it again.",
      },
    })
    .where(eq(userJob.state, "running"))
    .returning({ id: userJob.id });
  return rows.length;
}

export async function stampLink(
  userId: string,
  field: "lastImportAt" | "lastSyncAt",
) {
  await db()
    .update(malLink)
    .set({ [field]: sql`now()` })
    .where(eq(malLink.userId, userId));
}

// ---- import ----

/** Our media for a provider's IDs of one kind (the importing list's own IDs). */
export async function findMediaByExternal(
  provider: "mal" | "anilist",
  kind: MediaKind,
  ids: readonly number[],
) {
  if (!ids.length) return new Map<number, number>();
  const rows = await db()
    .select({
      externalId: mediaExternalId.externalId,
      mediaId: mediaExternalId.mediaId,
    })
    .from(mediaExternalId)
    .where(
      and(
        eq(mediaExternalId.provider, provider),
        eq(mediaExternalId.kind, kind),
        inArray(mediaExternalId.externalId, [...ids]),
      ),
    );
  return new Map(rows.map((r) => [r.externalId, r.mediaId]));
}

export interface ImportRow {
  mediaId: number;
  entry: EntryFields;
  /** MAL's change time; null (XML) = now. */
  updatedAt: Date | null;
}

/**
 * One batch into the list under row locks: each row is inserted, updated or kept by `decide`.
 * An update keeps the local total_override (MAL has no such field).
 */
export async function mergeImported(
  userId: string,
  rows: ImportRow[],
  decide: (local: { updatedAt: Date } | null, row: ImportRow) => ImportDecision,
  syncedNow: boolean,
) {
  return db().transaction(async (tx) => {
    const existing = await tx
      .select({ mediaId: listEntry.mediaId, updatedAt: listEntry.updatedAt })
      .from(listEntry)
      .where(
        and(
          eq(listEntry.userId, userId),
          inArray(
            listEntry.mediaId,
            rows.map((r) => r.mediaId),
          ),
        ),
      )
      .for("update");
    const local = new Map(existing.map((e) => [e.mediaId, e]));
    const counts = { inserted: 0, updated: 0, kept: 0 };
    const malSyncedAt = syncedNow ? sql`now()` : null;
    for (const row of rows) {
      const decision = decide(local.get(row.mediaId) ?? null, row);
      const updatedAt = row.updatedAt ?? sql`now()`;
      if (decision === "insert") {
        await tx
          .insert(listEntry)
          .values({
            ...row.entry,
            userId,
            mediaId: row.mediaId,
            updatedAt,
            malSyncedAt,
          })
          .onConflictDoNothing();
        counts.inserted++;
      } else if (decision === "update") {
        await tx
          .update(listEntry)
          .set({
            ...row.entry,
            totalOverride: undefined,
            updatedAt,
            malSyncedAt,
          })
          .where(
            and(
              eq(listEntry.userId, userId),
              eq(listEntry.mediaId, row.mediaId),
            ),
          );
        counts.updated++;
      } else counts.kept++;
    }
    return counts;
  });
}

// ---- sync ----

/** Every list entry with its MAL ID (the lowest, if the catalog merged several) for the sync diff. */
export async function findSyncEntries(userId: string) {
  return db()
    .select({
      kind: media.kind,
      mediaId: listEntry.mediaId,
      // A per-row lookup on media_external_id_media_idx; a join would hash the whole MAL ID table.
      malId: sql<number | null>`(
        SELECT min(${mediaExternalId.externalId}) FROM ${mediaExternalId}
        WHERE ${mediaExternalId.mediaId} = ${listEntry.mediaId}
          AND ${mediaExternalId.provider} = 'mal' AND ${mediaExternalId.kind} = ${media.kind})`,
      title: media.titleRomaji,
      updatedAt: listEntry.updatedAt,
      entry: {
        status: listEntry.status,
        progress: listEntry.progress,
        progressVolumes: listEntry.progressVolumes,
        totalOverride: listEntry.totalOverride,
        score: listEntry.score,
        repeatCount: listEntry.repeatCount,
        isRepeating: listEntry.isRepeating,
        startedAt: listEntry.startedAt,
        finishedAt: listEntry.finishedAt,
        notes: listEntry.notes,
      },
    })
    .from(listEntry)
    .innerJoin(media, eq(media.id, listEntry.mediaId))
    .where(eq(listEntry.userId, userId));
}

export async function markSynced(userId: string, mediaId: number) {
  await db()
    .update(listEntry)
    .set({ malSyncedAt: sql`now()` })
    .where(and(eq(listEntry.userId, userId), eq(listEntry.mediaId, mediaId)));
}

/** The newest job of one kind for the settings page. */
export async function latestUserJob(userId: string, kind: JobKind) {
  const [row] = await db()
    .select()
    .from(userJob)
    .where(and(eq(userJob.userId, userId), eq(userJob.kind, kind)))
    .orderBy(desc(userJob.createdAt))
    .limit(1);
  return row ?? null;
}
