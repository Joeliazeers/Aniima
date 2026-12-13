import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { config } from "@/config";
import { db } from "@/server/db/client";
import { listEntry, listView, media, user } from "@/server/db/schema";
import type { ListCursor } from "./list-params";
import type { ListKind, ListQuery, ListSort } from "./list-query";
import type { EntryFields, ListState, ListStatus, MediaTotals } from "./rules";

const entryColumns = {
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
};

const mediaTotals = {
  kind: media.kind,
  status: media.status,
  total: sql<
    number | null
  >`CASE ${media.kind} WHEN 'anime' THEN ${media.episodes} ELSE ${media.chapters} END`,
  volumes: media.volumes,
};

const cardColumns = {
  id: media.id,
  kind: media.kind,
  format: media.format,
  slug: media.slug,
  titleRomaji: media.titleRomaji,
  titleEnglish: media.titleEnglish,
  coverUrl: media.coverUrl,
  coverColor: media.coverColor,
  scoreDisplay: media.scoreDisplay,
  startYear: media.startYear,
  status: media.status,
  visibility: media.visibility,
  season: media.season,
  seasonYear: media.seasonYear,
};

const visibleTo = (userId: string) =>
  or(eq(media.visibility, "public"), eq(media.ownerId, userId));

const ownEntry = (userId: string, mediaId: number) =>
  and(eq(listEntry.userId, userId), eq(listEntry.mediaId, mediaId));

export async function findEntry(
  userId: string,
  mediaId: number,
): Promise<EntryFields | null> {
  const [row] = await db()
    .select(entryColumns)
    .from(listEntry)
    .where(ownEntry(userId, mediaId));
  return row ?? null;
}

/** The totals of each visible title and the user's entry for it, in one query (cards, the detail page). */
export async function findListStates(
  userId: string,
  mediaIds: readonly number[],
): Promise<Map<number, ListState>> {
  if (mediaIds.length === 0) return new Map();
  const rows = await db()
    .select({ id: media.id, media: mediaTotals, entry: entryColumns })
    .from(media)
    .leftJoin(
      listEntry,
      and(eq(listEntry.mediaId, media.id), eq(listEntry.userId, userId)),
    )
    .where(and(inArray(media.id, [...mediaIds]), visibleTo(userId)));
  return new Map(
    rows.map((r) => [
      r.id,
      // Drizzle's left join gives a null object when there's no entry.
      { media: r.media, entry: r.entry },
    ]),
  );
}

/** What `decide` returns: its result, and the row to write (null = delete it, undefined = leave it). */
interface Decision<T> {
  result: T;
  write?: EntryFields | null;
}

/**
 * Reads the title (public, or the user's own custom entry) and the entry under a row lock, lets `decide`
 * apply the rules, then writes its decision. Two tabs changing one entry take turns instead of losing a write.
 */
export function withEntry<T>(
  userId: string,
  mediaId: number,
  decide: (media: MediaTotals | null, entry: EntryFields | null) => Decision<T>,
): Promise<T> {
  return db().transaction(async (tx) => {
    // FOR UPDATE locks nothing before the first add; this makes two tabs' first adds take turns too.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${userId}), ${mediaId})`,
    );
    const [title] = await tx
      .select(mediaTotals)
      .from(media)
      .where(and(eq(media.id, mediaId), visibleTo(userId)));
    const [entry] = await tx
      .select(entryColumns)
      .from(listEntry)
      .where(ownEntry(userId, mediaId))
      .for("update");
    const { result, write } = decide(title ?? null, entry ?? null);
    if (write === null) {
      await tx.delete(listEntry).where(ownEntry(userId, mediaId));
    } else if (write) {
      const row = { ...write, updatedAt: sql`now()` };
      await tx
        .insert(listEntry)
        .values({ userId, mediaId, ...row })
        .onConflictDoUpdate({
          target: [listEntry.userId, listEntry.mediaId],
          set: row,
        });
    }
    return result;
  });
}

/** Keyset order per sort: the key (ties broken by entry id, same direction) and the type to cast a cursor to. */
const SORT_KEYS: Record<
  ListSort,
  { key: SQL; type: string; dir: "asc" | "desc" }
> = {
  updated: {
    key: sql`${listEntry.updatedAt}`,
    type: "timestamptz",
    dir: "desc",
  },
  title: { key: sql`${media.titleRomaji}`, type: "text", dir: "asc" },
  // Unscored and undated entries sort last.
  score: {
    key: sql`coalesce(${listEntry.score}, 0)`,
    type: "int",
    dir: "desc",
  },
  progress: { key: sql`${listEntry.progress}`, type: "int", dir: "desc" },
  started: {
    key: sql`coalesce(${listEntry.startedAt}, '0001-01-01'::date)`,
    type: "date",
    dir: "desc",
  },
};

const escapeLike = (q: string) => q.replace(/[\\%_]/g, (c) => `\\${c}`);

/** One page of the user's list (04 §4.3): keyset, `limit` rows plus one to know whether more follow. */
export async function findListPage(
  userId: string,
  query: ListQuery,
  after: ListCursor | null,
  limit: number,
) {
  const { key, type, dir: base } = SORT_KEYS[query.sort];
  const dir = query.reverse ? (base === "asc" ? "desc" : "asc") : base;
  const order = dir === "asc" ? asc : desc;
  const pattern = `%${escapeLike(query.q)}%`;
  const rows = await db()
    .select({
      sortKey: sql<string>`${key}::text`,
      entryId: listEntry.id,
      updatedAt: listEntry.updatedAt,
      card: cardColumns,
      media: mediaTotals,
      entry: entryColumns,
    })
    .from(listEntry)
    .innerJoin(media, eq(media.id, listEntry.mediaId))
    .where(
      and(
        eq(listEntry.userId, userId),
        eq(media.kind, query.kind),
        query.status === "all" ? undefined : eq(listEntry.status, query.status),
        query.q
          ? or(
              ilike(media.titleRomaji, pattern),
              ilike(media.titleEnglish, pattern),
            )
          : undefined,
        after
          ? sql`(${key}, ${listEntry.id}) ${sql.raw(dir === "asc" ? ">" : "<")} (${after.key}::${sql.raw(type)}, ${after.id})`
          : undefined,
      ),
    )
    .orderBy(order(key), order(listEntry.id))
    .limit(limit + 1);
  const last = rows.length > limit ? rows[limit - 1] : undefined;
  return {
    rows: rows.slice(0, limit),
    next: last ? { key: last.sortKey, id: last.entryId } : null,
  };
}

export type ListPageRow = Awaited<
  ReturnType<typeof findListPage>
>["rows"][number];

/** Entries per status for one kind: the chip counts. */
export async function countByStatus(userId: string, kind: ListKind) {
  const rows = await db()
    .select({ status: listEntry.status, n: sql<number>`count(*)::int` })
    .from(listEntry)
    .innerJoin(media, eq(media.id, listEntry.mediaId))
    .where(and(eq(listEntry.userId, userId), eq(media.kind, kind)))
    .groupBy(listEntry.status);
  return new Map<ListStatus, number>(rows.map((r) => [r.status, r.n]));
}

export type ListView = (typeof listView.enumValues)[number];

export async function findListView(userId: string): Promise<ListView> {
  const [row] = await db()
    .select({ view: user.listView })
    .from(user)
    .where(eq(user.id, userId));
  return row?.view ?? "table";
}

export async function saveListView(userId: string, view: ListView) {
  await db().update(user).set({ listView: view }).where(eq(user.id, userId));
}

/** Dev seed only (scripts/seed-dev.ts): replaces a user's list with these entries in one statement each. */
export async function replaceList(
  userId: string,
  entries: (EntryFields & { mediaId: number })[],
) {
  await db().transaction(async (tx) => {
    await tx.delete(listEntry).where(eq(listEntry.userId, userId));
    for (let i = 0; i < entries.length; i += config.catalog.upsertBatchSize)
      await tx
        .insert(listEntry)
        .values(
          entries
            .slice(i, i + config.catalog.upsertBatchSize)
            .map((e) => ({ ...e, userId })),
        );
  });
}

/** Dev seed only: public titles of one kind, most popular first. */
export async function findPopularIds(kind: ListKind, limit: number) {
  const rows = await db()
    .select({ id: media.id, ...mediaTotals })
    .from(media)
    .where(
      and(
        eq(media.kind, kind),
        eq(media.visibility, "public"),
        eq(media.isNsfw, false),
      ),
    )
    .orderBy(desc(media.popularity), desc(media.id))
    .limit(limit);
  return rows;
}

interface NewCustomMedia {
  kind: ListKind;
  format: (typeof media.$inferInsert)["format"];
  title: string;
  slug: string | null;
  total: number | null;
}

/**
 * A custom title (04 §4.3): a private media row owned by the user, and its entry, in one transaction.
 * It lives in this repo because it only ever exists as someone's list entry until an admin promotes it.
 */
export async function insertCustomEntry(
  userId: string,
  title: NewCustomMedia,
  entry: EntryFields,
) {
  return db().transaction(async (tx) => {
    const [row] = await tx
      .insert(media)
      .values({
        kind: title.kind,
        format: title.format,
        titleRomaji: title.title,
        slug: title.slug,
        [title.kind === "anime" ? "episodes" : "chapters"]: title.total,
        visibility: "private",
        ownerId: userId,
      })
      .returning({ id: media.id });
    if (!row) throw new Error("custom media insert returned no row");
    await tx.insert(listEntry).values({ ...entry, userId, mediaId: row.id });
    return row.id;
  });
}

export interface EntryRowsFilter {
  kind: ListKind;
  status: ListStatus;
  /** Anime only: the media's season. */
  season?: { season: "winter" | "spring" | "summer" | "fall"; year: number };
}

/** The newest entries matching `where`, as list rows (a card plus what its quick actions need). */
function newestEntryRows(where: SQL | undefined, limit: number) {
  return db()
    .select({
      updatedAt: listEntry.updatedAt,
      card: cardColumns,
      media: mediaTotals,
      entry: entryColumns,
    })
    .from(listEntry)
    .innerJoin(media, eq(media.id, listEntry.mediaId))
    .where(where)
    .orderBy(desc(listEntry.updatedAt), desc(listEntry.id))
    .limit(limit);
}

/** The newest entries matching a filter: the profile's "This Season", "Currently reading", /home's Continue rows. */
export async function findEntryRows(
  userId: string,
  filter: EntryRowsFilter,
  limit: number,
) {
  return newestEntryRows(
    and(
      eq(listEntry.userId, userId),
      eq(listEntry.status, filter.status),
      eq(media.kind, filter.kind),
      filter.season
        ? and(
            eq(media.season, filter.season.season),
            eq(media.seasonYear, filter.season.year),
          )
        : undefined,
    ),
    limit,
  );
}

/** /home's "Recently updated": the newest entries outside Watching/Reading (the Continue rows), both kinds. */
export async function findRecentEntries(userId: string, limit: number) {
  return newestEntryRows(
    and(eq(listEntry.userId, userId), ne(listEntry.status, "current")),
    limit,
  );
}

export type EntryRow = Awaited<ReturnType<typeof findEntryRows>>[number];

/** Everything /list holds, for the export: one statement, no pagination (an export is the whole list). */
export async function findExportRows(userId: string) {
  return db()
    .select({
      kind: media.kind,
      title: media.titleRomaji,
      malId: sql<
        number | null
      >`(SELECT min(x.external_id) FROM media_external_id x WHERE x.media_id = ${media.id} AND x.provider = 'mal' AND x.kind = ${media.kind})`,
      ...entryColumns,
      updatedAt: listEntry.updatedAt,
    })
    .from(listEntry)
    .innerJoin(media, eq(media.id, listEntry.mediaId))
    .where(eq(listEntry.userId, userId))
    .orderBy(asc(media.kind), asc(media.titleRomaji));
}

export type ExportRow = Awaited<ReturnType<typeof findExportRows>>[number];
