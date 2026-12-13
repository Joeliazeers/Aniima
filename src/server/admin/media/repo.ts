import {
  and,
  desc,
  eq,
  ilike,
  isNull,
  lt,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { config } from "@/config";
import { db } from "@/server/db/client";
import {
  type AuditDiff,
  listEntry,
  media,
  mediaExternalId,
} from "@/server/db/schema";
import type { MediaInput } from "./input";
import { insertAudit } from "../repo";

// Admin → Media (DESIGN.md "Admin"): the keyset table and the audited create / edit / delete.

type Kind = (typeof media.kind.enumValues)[number];
type Status = (typeof media.status.enumValues)[number];

export interface MediaTableQuery {
  q?: string;
  kind?: Kind;
  status?: Status | "none";
  visibility?: "public" | "private";
  /** Keyset: rows with a smaller id (newest first). */
  before?: number;
}

const likePattern = (q: string) => `%${q.replace(/[\\%_]/g, "\\$&")}%`;

/** `pageSize + 1` rows, newest first; a numeric `q` also matches the id. */
export function mediaPage(query: MediaTableQuery) {
  const where: (SQL | undefined)[] = [];
  if (query.kind) where.push(eq(media.kind, query.kind));
  if (query.status)
    where.push(
      query.status === "none"
        ? isNull(media.status)
        : eq(media.status, query.status),
    );
  if (query.visibility) where.push(eq(media.visibility, query.visibility));
  if (query.before !== undefined) where.push(lt(media.id, query.before));
  if (query.q) {
    const pattern = likePattern(query.q);
    where.push(
      or(
        ilike(media.titleRomaji, pattern),
        ilike(media.titleEnglish, pattern),
        /^\d{1,15}$/.test(query.q) ? eq(media.id, Number(query.q)) : undefined,
      ),
    );
  }
  return db()
    .select({
      id: media.id,
      kind: media.kind,
      format: media.format,
      titleRomaji: media.titleRomaji,
      coverUrl: media.coverUrl,
      coverColor: media.coverColor,
      status: media.status,
      season: media.season,
      seasonYear: media.seasonYear,
      startYear: media.startYear,
      episodes: media.episodes,
      chapters: media.chapters,
      scoreDisplay: media.scoreDisplay,
      visibility: media.visibility,
      updatedAt: media.updatedAt,
    })
    .from(media)
    .where(and(...where))
    .orderBy(desc(media.id))
    .limit(config.admin.pageSize + 1);
}

/** The edit form's row, its external IDs, and how many lists hold it. */
export async function findMediaForEdit(id: number) {
  const [row] = await db().select().from(media).where(eq(media.id, id));
  if (!row) return null;
  const [ids, [listed]] = await Promise.all([
    db()
      .select({
        provider: mediaExternalId.provider,
        kind: mediaExternalId.kind,
        externalId: mediaExternalId.externalId,
        hashed: sql<boolean>`${mediaExternalId.sourceHash} IS NOT NULL`,
      })
      .from(mediaExternalId)
      .where(eq(mediaExternalId.mediaId, id)),
    db()
      .select({ n: sql<number>`count(*)::int` })
      .from(listEntry)
      .where(eq(listEntry.mediaId, id)),
  ]);
  return { media: row, externalIds: ids, listed: listed?.n ?? 0 };
}

type Row = typeof media.$inferSelect;

/** The changed fields only, as [before, after]; arrays and dates compare by value. */
function diffOf(
  before: Row,
  after: MediaInput & { slug: string | null },
): AuditDiff {
  const diff: AuditDiff = {};
  for (const [key, value] of Object.entries(after)) {
    if (key === "slug") continue; // derived from the title, which the diff already shows
    const old = before[key as keyof MediaInput];
    // genre_ids is a set: the importer's order is not a change.
    const same =
      key === "genreIds"
        ? JSON.stringify([...before.genreIds].sort((a, b) => a - b)) ===
          JSON.stringify(value)
        : JSON.stringify(old) === JSON.stringify(value);
    if (!same) diff[key] = [old, value];
  }
  return diff;
}

/** One transaction: every row and its audit line, or none. Returns the new ids in input order. */
export async function insertMediaMany(
  rows: (MediaInput & { slug: string | null })[],
  actorId: string,
  source: "manual" | "bulk",
) {
  return db().transaction(async (tx) => {
    const ids: number[] = [];
    for (const values of rows) {
      const [row] = await tx
        .insert(media)
        .values(values)
        .returning({ id: media.id });
      if (!row) throw new Error("media insert returned no row");
      await insertAudit(
        {
          actorId,
          action: "create",
          entity: "media",
          entityId: String(row.id),
          diff: { title: [null, values.titleRomaji], source: [null, source] },
        },
        tx,
      );
      ids.push(row.id);
    }
    return ids;
  });
}

export async function insertMedia(
  values: MediaInput & { slug: string | null },
  actorId: string,
) {
  const [id] = await insertMediaMany([values], actorId, "manual");
  if (id === undefined) throw new Error("media insert returned no row");
  return id;
}

/**
 * Locks the row, writes only what changed, audits the diff. Null = no such media. The kind is fixed after
 * create (external IDs and list totals depend on it), and the form's kind decided which fields it checked.
 */
export async function updateMedia(
  id: number,
  values: MediaInput & { slug: string | null },
  actorId: string,
) {
  return db().transaction(async (tx) => {
    const [before] = await tx
      .select()
      .from(media)
      .where(eq(media.id, id))
      .for("update");
    if (!before) return null;
    if (before.kind !== values.kind) return "kind_changed" as const;
    const diff = diffOf(before, values);
    if (Object.keys(diff).length === 0) return diff;
    await tx
      .update(media)
      .set({ ...values, updatedAt: sql`now()` })
      .where(eq(media.id, id));
    await insertAudit(
      {
        actorId,
        action: "update",
        entity: "media",
        entityId: String(id),
        diff,
      },
      tx,
    );
    return diff;
  });
}

export type DeleteOutcome =
  { deleted: true } | { deleted: false; listed: number } | null;

/** A listed title can't go (list_entry's FK is NO ACTION, 02); the count says why. Null = no such media. */
export async function deleteMedia(
  id: number,
  actorId: string,
): Promise<DeleteOutcome> {
  return db().transaction(async (tx) => {
    const [row] = await tx
      .select({ title: media.titleRomaji, kind: media.kind })
      .from(media)
      .where(eq(media.id, id))
      .for("update");
    if (!row) return null;
    const [listed] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(listEntry)
      .where(eq(listEntry.mediaId, id));
    if (listed?.n) return { deleted: false, listed: listed.n };
    await tx.delete(media).where(eq(media.id, id));
    await insertAudit(
      {
        actorId,
        action: "delete",
        entity: "media",
        entityId: String(id),
        diff: { title: [row.title, null], kind: [row.kind, null] },
      },
      tx,
    );
    return { deleted: true };
  });
}
