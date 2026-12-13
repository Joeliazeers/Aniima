import {
  and,
  desc,
  eq,
  getTableColumns,
  inArray,
  isNull,
  lt,
  notExists,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import postgres from "postgres";
import { config } from "@/config";
import { db } from "@/server/db/client";
import {
  genre,
  importRun,
  media,
  mediaExternalId,
  mediaOrg,
  mediaPerson,
  mediaRelation,
  mediaTag,
  type ClampedDate,
  type FailedRecord,
  type IdentityConflict,
  type MediaVideo,
  type StreamingLink,
  type releaseStatus,
} from "@/server/db/schema";
import type { CursorPosition } from "./browse-params";
import type { Sort } from "./browse-query";
import { inverseRelation, RELATION_ORDER, type Relation } from "./relations";
import type { ExternalId, MediaKind, Provider } from "@/server/providers/types";

type ReleaseStatus = (typeof releaseStatus.enumValues)[number];
/** LIMIT for "no limit": more than the catalog will ever hold. */
const MAX_ROWS = 2 ** 31 - 1;

// SQL for the catalog upsert (docs/plan/03-data-ingestion.md, "Upsert strategy"). Each set-based statement
// takes one jsonb parameter, so a 500-record batch is one round trip per step, whatever its size.

type Tx = Parameters<Parameters<ReturnType<typeof db>["transaction"]>[0]>[0];
export type MediaRow = typeof media.$inferSelect;
export type MediaValues = Partial<MediaRow> & { id: number };
export interface Identity {
  mediaId: number;
  provider: Provider;
  kind: MediaKind;
  externalId: number;
  hasHash: boolean;
  /** The media's format and start year, for MAL's takeover guard (docs/plan/03). */
  format?: string | null;
  startYear?: number | null;
}
export interface IdRow {
  provider: Provider;
  kind: MediaKind;
  externalId: number;
  mediaId: number;
}

const COLUMNS: Record<string, { name: string; generated?: unknown }> =
  getTableColumns(media);
// Columns the importer never writes: identity, ownership, the bayes job's output, timestamps, generated ones.
const NOT_IMPORTED = new Set([
  "id",
  "kind",
  "scoreBayes",
  "visibility",
  "ownerId",
  "createdAt",
  "updatedAt",
]);
const IMPORTED = Object.keys(COLUMNS).filter(
  (key) => !NOT_IMPORTED.has(key) && !COLUMNS[key]?.generated,
);

const json = (value: unknown) => sql`${JSON.stringify(value)}::jsonb`;
const columnList = (names: string[], prefix?: string) =>
  sql.join(
    names.map((name) =>
      prefix
        ? sql`${sql.identifier(prefix)}.${sql.identifier(name)}`
        : sql.identifier(name),
    ),
    sql`, `,
  );
/** camelCase media values → the snake_case keys jsonb_populate_recordset expects. */
const toColumns = (row: MediaValues) =>
  Object.fromEntries(
    Object.entries(row).flatMap(([key, value]) => {
      const name = COLUMNS[key]?.name;
      return name ? [[name, value]] : [];
    }),
  );
const idRows = (rows: IdRow[]) =>
  rows.map((r) => ({
    provider: r.provider,
    kind: r.kind,
    external_id: r.externalId,
    media_id: r.mediaId,
  }));
const KEY_COLUMNS = sql`provider provider, kind media_kind, external_id integer, media_id bigint`;

function catalogRepo(q: Tx) {
  async function rows<T>(query: SQL) {
    return [...(await q.execute(query))] as T[];
  }

  return {
    /** Every external ID of every media that any of `keys` points to (offline_db slots included). */
    async findIdentities(keys: ExternalId[]): Promise<Identity[]> {
      if (keys.length === 0) return [];
      const found = await rows<{
        media_id: string;
        provider: Provider;
        kind: MediaKind;
        external_id: number;
        has_hash: boolean;
        format: string | null;
        start_year: number | null;
      }>(sql`
        SELECT e.media_id, e.provider, e.kind, e.external_id, e.source_hash IS NOT NULL AS has_hash,
          md.format, md.start_year
        FROM media_external_id e
        JOIN media md ON md.id = e.media_id
        WHERE e.media_id IN (
          SELECT m.media_id
          FROM jsonb_to_recordset(${json(keys)}) AS k(provider provider, kind media_kind, id integer)
          JOIN media_external_id m
            ON m.provider = k.provider AND m.kind = k.kind AND m.external_id = k.id
        )`);
      return found.map((r) => ({
        mediaId: Number(r.media_id),
        provider: r.provider,
        kind: r.kind,
        externalId: r.external_id,
        hasHash: r.has_hash,
        format: r.format,
        startYear: r.start_year,
      }));
    },

    /** Media IDs for exact keys (relation targets). */
    async findMediaIds(keys: ExternalId[]): Promise<IdRow[]> {
      if (keys.length === 0) return [];
      const found = await rows<{
        provider: Provider;
        kind: MediaKind;
        external_id: number;
        media_id: string;
      }>(sql`
        SELECT m.provider, m.kind, m.external_id, m.media_id
        FROM jsonb_to_recordset(${json(keys)}) AS k(provider provider, kind media_kind, id integer)
        JOIN media_external_id m
          ON m.provider = k.provider AND m.kind = k.kind AND m.external_id = k.id`);
      return found.map((r) => ({
        provider: r.provider,
        kind: r.kind,
        externalId: r.external_id,
        mediaId: Number(r.media_id),
      }));
    },

    /** IDs taken from the identity sequence up front, so new rows never depend on RETURNING order. */
    async allocateMediaIds(count: number): Promise<number[]> {
      if (count === 0) return [];
      const found = await rows<{ id: string }>(
        sql`SELECT nextval(pg_get_serial_sequence('media', 'id')) AS id FROM generate_series(1, ${count})`,
      );
      return found.map((r) => Number(r.id));
    },

    async insertMedia(values: (MediaValues & Pick<MediaRow, "kind">)[]) {
      if (values.length === 0) return;
      const names = ["id", "kind", ...IMPORTED].map(
        (key) => COLUMNS[key]?.name ?? key,
      );
      await q.execute(sql`
        INSERT INTO media (${columnList(names)}) OVERRIDING SYSTEM VALUE
        SELECT ${columnList(names, "v")}
        FROM jsonb_populate_recordset(NULL::media, ${json(values.map(toColumns))}) AS v`);
    },

    /** Writes only the imported columns, so score_bayes, visibility and owner_id are never touched. */
    async updateMedia(values: MediaValues[]) {
      if (values.length === 0) return;
      const names = IMPORTED.map((key) => COLUMNS[key]?.name ?? key);
      await q.execute(sql`
        UPDATE media AS m SET (${columnList(names)}, updated_at) = (${columnList(names, "v")}, now())
        FROM jsonb_populate_recordset(NULL::media, ${json(values.map(toColumns))}) AS v
        WHERE m.id = v.id`);
    },

    async findMedia(ids: number[]): Promise<MediaRow[]> {
      if (ids.length === 0) return [];
      return q.select().from(media).where(inArray(media.id, ids));
    },

    /** The hash gate: returns exactly the records whose own row is new or whose hash changed. */
    async upsertOwnIds(
      values: (IdRow & { hash: string | null })[],
    ): Promise<IdRow[]> {
      if (values.length === 0) return [];
      const payload = idRows(values).map((r, i) => ({
        ...r,
        source_hash: values[i]?.hash,
      }));
      const changed = await rows<{
        provider: Provider;
        kind: MediaKind;
        external_id: number;
        media_id: string;
      }>(sql`
        INSERT INTO media_external_id (provider, kind, external_id, media_id, source_hash)
        SELECT provider, kind, external_id, media_id, source_hash
        FROM jsonb_to_recordset(${json(payload)}) AS v(${KEY_COLUMNS}, source_hash text)
        ON CONFLICT (provider, kind, external_id) DO UPDATE
          SET source_hash = excluded.source_hash, updated_at = now()
          WHERE media_external_id.source_hash IS DISTINCT FROM excluded.source_hash
        RETURNING provider, kind, external_id, media_id`);
      return changed.map((r) => ({
        provider: r.provider,
        kind: r.kind,
        externalId: r.external_id,
        mediaId: Number(r.media_id),
      }));
    },

    /** Cross-IDs learned from another provider: no hash until that provider is fetched itself. */
    async insertCrossIds(values: IdRow[]) {
      if (values.length === 0) return;
      await q.execute(sql`
        INSERT INTO media_external_id (provider, kind, external_id, media_id)
        SELECT provider, kind, external_id, media_id
        FROM jsonb_to_recordset(${json(idRows(values))}) AS v(${KEY_COLUMNS})
        ON CONFLICT DO NOTHING`);
    },

    /**
     * Inserts names not stored yet, then returns name → id. The NOT EXISTS filter keeps known names
     * from consuming identity values (genre.id is a smallint).
     */
    async ensureNamed(
      table: "genre" | "tag" | "organization" | "person",
      values: Record<string, unknown>[],
    ): Promise<Map<string, number>> {
      if (values.length === 0) return new Map();
      const names = Object.keys(values[0] ?? {});
      const t = sql.identifier(table);
      await q.execute(sql`
        INSERT INTO ${t} (${columnList(names)})
        SELECT ${columnList(names, "v")}
        FROM jsonb_populate_recordset(NULL::${t}, ${json(values)}) AS v
        WHERE NOT EXISTS (SELECT 1 FROM ${t} AS e WHERE e.name = v.name)
        ON CONFLICT DO NOTHING`);
      const found = await rows<{ id: string; name: string }>(sql`
        SELECT id, name FROM ${t}
        WHERE name IN (SELECT jsonb_array_elements_text(${json(values.map((v) => v.name))}))`);
      return new Map(found.map((r) => [r.name, Number(r.id)]));
    },

    /** Child tables are replaced wholesale for the given media (03: delete + insert, owner records only). */
    async replaceTags(
      mediaIds: number[],
      values: (typeof mediaTag.$inferInsert)[],
    ) {
      await q.delete(mediaTag).where(inArray(mediaTag.mediaId, mediaIds));
      if (values.length)
        await q.insert(mediaTag).values(values).onConflictDoNothing();
    },
    async replaceOrgs(
      mediaIds: number[],
      values: (typeof mediaOrg.$inferInsert)[],
    ) {
      await q.delete(mediaOrg).where(inArray(mediaOrg.mediaId, mediaIds));
      if (values.length)
        await q.insert(mediaOrg).values(values).onConflictDoNothing();
    },
    async replacePeople(
      mediaIds: number[],
      values: (typeof mediaPerson.$inferInsert)[],
    ) {
      await q.delete(mediaPerson).where(inArray(mediaPerson.mediaId, mediaIds));
      if (values.length)
        await q.insert(mediaPerson).values(values).onConflictDoNothing();
    },
    async replaceRelations(
      mediaIds: number[],
      values: (typeof mediaRelation.$inferInsert)[],
    ) {
      await q
        .delete(mediaRelation)
        .where(inArray(mediaRelation.mediaId, mediaIds));
      if (values.length)
        await q.insert(mediaRelation).values(values).onConflictDoNothing();
    },

    async addRunStats(
      runId: number,
      stats: { inserted: number; updated: number; skipped: number },
      conflicts: IdentityConflict[],
      malMismatches: { malId: number; mediaId: number }[] = [],
    ) {
      await q.execute(sql`
        UPDATE import_run SET
          inserted = inserted + ${stats.inserted},
          updated = updated + ${stats.updated},
          skipped = skipped + ${stats.skipped},
          notes = notes || jsonb_build_object(
            'conflicts', coalesce(notes -> 'conflicts', '[]'::jsonb) || ${json(conflicts)})
            || CASE WHEN ${malMismatches.length} > 0 THEN jsonb_build_object(
              'malMismatches', coalesce(notes -> 'malMismatches', '[]'::jsonb) || ${json(malMismatches)})
              ELSE '{}'::jsonb END
        WHERE id = ${runId}`);
    },
  };
}

export type CatalogRepo = ReturnType<typeof catalogRepo>;

/**
 * Batches from overlapping jobs (a seed and a refresh) take turns: two transactions that both see a
 * title as new would otherwise each insert a media row, and one would be left without its IDs.
 */
export function inCatalogTransaction<T>(fn: (repo: CatalogRepo) => Promise<T>) {
  return db().transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext('catalog_upsert'))`,
    );
    return fn(catalogRepo(tx));
  });
}

export async function insertImportRun(
  provider: Provider,
  kind: (typeof importRun.$inferInsert)["kind"],
  job?: string,
): Promise<number> {
  const [run] = await db()
    .insert(importRun)
    .values({ provider, kind, notes: job ? { job } : {} })
    .returning({ id: importRun.id });
  if (!run) throw new Error("import_run insert returned no row");
  return run.id;
}

/** The newest run of this provider + kind that never finished: what a re-sent seed resumes. */
export async function findUnfinishedRun(
  provider: Provider,
  kind: (typeof importRun.$inferInsert)["kind"],
): Promise<{ id: number; cursor?: string } | undefined> {
  const [run] = await db()
    .select({ id: importRun.id, notes: importRun.notes })
    .from(importRun)
    .where(
      and(
        eq(importRun.provider, provider),
        eq(importRun.kind, kind),
        isNull(importRun.finishedAt),
      ),
    )
    .orderBy(desc(importRun.id))
    .limit(1);
  return run && { id: run.id, cursor: run.notes.cursor };
}

export async function saveRunCursor(runId: number, cursor: string) {
  await db().execute(
    sql`UPDATE import_run SET notes = notes || jsonb_build_object('cursor', ${cursor}::text) WHERE id = ${runId}`,
  );
}

/** Counts failed items; the ones Postgres rejected are also listed in notes.failedRecords. */
export async function addRunFailed(
  runId: number,
  failed: number,
  rejected: FailedRecord[],
) {
  const notes = rejected.length
    ? sql`, notes = notes || jsonb_build_object('failedRecords',
        coalesce(notes -> 'failedRecords', '[]') || ${json(rejected)})`
    : sql``;
  await db().execute(
    sql`UPDATE import_run SET failed = failed + ${failed}${notes} WHERE id = ${runId}`,
  );
}

/**
 * "SQLSTATE message" when Postgres refused the values written, so the same rows fail every time: class
 * 22 (data exception), 23 (integrity) or 54 (limit, e.g. an index row too big). Else undefined.
 */
export function rejectedValue(err: unknown): string | undefined {
  for (let e: unknown = err; e instanceof Error; e = e.cause)
    if (e instanceof postgres.PostgresError && /^(22|23|54)/.test(e.code))
      return `${e.code} ${e.message}`;
  return undefined;
}

/** Adds to the run's clamped-date count; examples stop growing at `keep`. */
export async function addRunClampedDates(
  runId: number,
  clamped: ClampedDate[],
  keep: number,
) {
  await db().execute(sql`
    UPDATE import_run SET notes = notes || jsonb_build_object('clampedDates', jsonb_build_object(
      'count', coalesce((notes #>> '{clampedDates,count}')::int, 0) + ${clamped.length},
      'examples', jsonb_path_query_array(
        coalesce(notes #> '{clampedDates,examples}', '[]') || ${json(clamped)},
        ${`$[0 to ${String(keep - 1)}]`}::jsonpath)))
    WHERE id = ${runId}`);
}

export async function finishImportRun(runId: number) {
  await db()
    .update(importRun)
    .set({ finishedAt: sql`now()` })
    .where(eq(importRun.id, runId));
}

/**
 * IDs of `provider` due for a fetch, in refresh priority (docs/plan/03): releasing/upcoming first, then
 * popularity, then the longest unfetched. Due = never fetched, or fetched before `staleBefore`
 * (null: never fetched only).
 */
/**
 * Anime with a MAL ID whose PVs were never asked (`mal_videos` NULL), most popular first. A title MAL has no
 * PV for gets `[]` and leaves this list, so a run only ever shrinks it and a stopped one resumes.
 */
export async function findAnimeWithoutMalVideos(limit: number) {
  return db()
    .select({ mediaId: media.id, malId: mediaExternalId.externalId })
    .from(mediaExternalId)
    .innerJoin(media, eq(media.id, mediaExternalId.mediaId))
    .where(
      and(
        eq(mediaExternalId.provider, "mal"),
        eq(mediaExternalId.kind, "anime"),
        isNull(media.malVideos),
      ),
    )
    .orderBy(desc(media.popularity), mediaExternalId.externalId)
    .limit(Number.isFinite(limit) ? limit : 1_000_000);
}

export async function setMalVideos(mediaId: number, videos: MediaVideo[]) {
  await db()
    .update(media)
    .set({ malVideos: videos })
    .where(eq(media.id, mediaId));
}

export async function findDueIds(options: {
  provider: Provider;
  staleBefore: Date | null;
  statuses?: ReleaseStatus[];
  /** Only media that have no ID from this provider (e.g. MAL-only titles). */
  withoutProvider?: Provider;
  kind?: MediaKind;
  limit: number;
}): Promise<ExternalId[]> {
  const x = mediaExternalId;
  const other = alias(mediaExternalId, "other");
  const rows = await db()
    .select({ provider: x.provider, kind: x.kind, id: x.externalId })
    .from(x)
    .innerJoin(media, eq(media.id, x.mediaId))
    .where(
      and(
        eq(x.provider, options.provider),
        options.kind && eq(x.kind, options.kind),
        options.staleBefore
          ? or(isNull(x.fetchedAt), lt(x.fetchedAt, options.staleBefore))
          : isNull(x.fetchedAt),
        options.statuses && inArray(media.status, options.statuses),
        options.withoutProvider &&
          notExists(
            db()
              .select({ one: sql`1` })
              .from(other)
              .where(
                and(
                  eq(other.mediaId, x.mediaId),
                  eq(other.provider, options.withoutProvider),
                ),
              ),
          ),
      ),
    )
    .orderBy(
      desc(sql`${media.status} IN ('releasing', 'not_yet_released')`),
      desc(media.popularity),
      sql`${x.fetchedAt} ASC NULLS FIRST`,
      x.externalId,
    )
    .limit(Number.isFinite(options.limit) ? options.limit : MAX_ROWS);
  return rows;
}

/** Stamps fetched_at on IDs a job just fetched (whether or not anything changed). */
export async function markFetched(keys: ExternalId[]) {
  if (!keys.length) return;
  await db().execute(sql`
    UPDATE media_external_id x SET fetched_at = now()
    FROM jsonb_to_recordset(${json(keys.map((k) => ({ provider: k.provider, kind: k.kind, external_id: k.id })))})
      AS k(provider provider, kind media_kind, external_id integer)
    WHERE (x.provider, x.kind, x.external_id) = (k.provider, k.kind, k.external_id)`);
}

/**
 * score_bayes = (v·R + m·C) / (v + m) per kind (docs/plan/03): R = score_display, v = popularity,
 * m = the given popularity percentile and C = the mean score, both over the kind's scored media.
 * Writes only rows whose value changes and returns how many.
 */
export async function updateBayesScores(percentile: number): Promise<number> {
  const result = await db().execute(sql`
    WITH stats AS (
      SELECT kind,
             percentile_cont(${percentile}) WITHIN GROUP (ORDER BY popularity) AS m,
             avg(score_display) AS c
      FROM media WHERE score_display IS NOT NULL GROUP BY kind
    ), next AS (
      SELECT md.id, CASE
        WHEN md.score_display IS NULL THEN NULL
        WHEN md.popularity + s.m = 0 THEN md.score_display
        ELSE round(((md.popularity * md.score_display + s.m * s.c) / (md.popularity + s.m))::numeric, 3)
      END AS bayes
      FROM media md LEFT JOIN stats s USING (kind)
    )
    UPDATE media SET score_bayes = next.bayes FROM next
    WHERE media.id = next.id AND media.score_bayes IS DISTINCT FROM next.bayes`);
  return result.count;
}

/** Fresh planner statistics after a bulk import (docs/plan/03, "Upsert strategy"). */
export async function analyzeMedia() {
  await db().execute(sql`ANALYZE media`);
}

// ---- Browse and search (docs/plan/02 "Evidence", 06). Card columns only; keyset pagination; no total count.

type Format = (typeof media.$inferSelect)["format"];
type Season = (typeof media.$inferSelect)["season"];

export interface BrowseQuery {
  kind: MediaKind;
  /** Free text, already normalized by browse-params. */
  q: string;
  formats: NonNullable<Format>[];
  genreIds: number[];
  statuses: ReleaseStatus[];
  /** Matches start_year; with `season`, season_year. */
  year?: number;
  season?: NonNullable<Season>;
  score?: number;
  sort: Sort;
  after?: CursorPosition;
  includeNsfw: boolean;
  limit: number;
}

export type MediaCard = Pick<
  MediaRow,
  | "id"
  | "kind"
  | "format"
  | "slug"
  | "titleRomaji"
  | "titleEnglish"
  | "coverUrl"
  | "coverColor"
  | "scoreDisplay"
  | "startYear"
  | "status"
>;

export interface BrowsePage {
  items: MediaCard[];
  /** Position of the last item when more follow; null on the last page (and for the typo tier). */
  next: CursorPosition | null;
  /** True when tier 0 found nothing and these are trigram (typo) matches. */
  fuzzy: boolean;
}

const CARD = {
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
};

/** Index order is `DESC NULLS LAST`; ORDER BY must spell it out or the planner won't use the index. */
const SORT_COLUMN = {
  popularity: media.popularity,
  score: media.scoreDisplay,
  newest: media.startDate,
};
const CURSOR_CAST = {
  popularity: sql`int`,
  score: sql`numeric`,
  newest: sql`date`,
};

/** `love sto` -> `love:* & sto:*`. Letters and digits only, so nothing in it is tsquery syntax. */
function prefixTsQuery(q: string): string | null {
  const words = q
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu);
  return words ? words.map((w) => `${w}:*`).join(" & ") : null;
}

function baseConditions(query: BrowseQuery): SQL[] {
  const conditions: (SQL | undefined)[] = [
    eq(media.visibility, "public"),
    eq(media.kind, query.kind),
    query.includeNsfw ? undefined : eq(media.isNsfw, false),
    query.formats.length ? inArray(media.format, query.formats) : undefined,
    query.statuses.length ? inArray(media.status, query.statuses) : undefined,
    query.genreIds.length
      ? sql`${media.genreIds} @> ARRAY[${sql.join(query.genreIds, sql`, `)}]::smallint[]`
      : undefined,
    query.year && query.season
      ? and(eq(media.seasonYear, query.year), eq(media.season, query.season))
      : query.year
        ? eq(media.startYear, query.year)
        : undefined,
    query.score ? sql`${media.scoreDisplay} >= ${query.score}` : undefined,
  ];
  return conditions.filter((c): c is SQL => c !== undefined);
}

/** Sort columns must never be NULL (keyset), so each sort adds its own guard. */
function sortConditions(sort: Sort): SQL[] {
  if (sort === "score")
    return [
      sql`${media.scoreDisplay} IS NOT NULL AND ${media.scoreBayes} IS NOT NULL`,
    ];
  if (sort === "newest")
    return [
      sql`${media.startDate} IS NOT NULL AND ${media.startDate} <= current_date`,
    ];
  return [];
}

type CardRow = MediaCard & { sortValue: number | string };

async function tierZero(
  query: BrowseQuery,
  tsquery: string | null,
): Promise<BrowsePage> {
  const conditions = [...baseConditions(query), ...sortConditions(query.sort)];
  if (tsquery)
    conditions.push(
      sql`${media.searchDoc} @@ to_tsquery('simple', ${tsquery})`,
    );
  if (query.after)
    conditions.push(
      sql`(${SORT_COLUMN[query.sort]}, ${media.id}) < (${query.after.value}::${CURSOR_CAST[query.sort]}, ${query.after.id})`,
    );
  return pageOf(query, await selectPage(query, conditions));
}

async function selectPage(
  query: BrowseQuery,
  conditions: SQL[],
): Promise<CardRow[]> {
  const column = SORT_COLUMN[query.sort];
  return db()
    .select({ ...CARD, sortValue: sql<number | string>`${column}` })
    .from(media)
    .where(and(...conditions))
    .orderBy(sql`${column} DESC NULLS LAST`, sql`${media.id} DESC NULLS LAST`)
    .limit(query.limit + 1);
}

function pageOf(query: BrowseQuery, rows: CardRow[]): BrowsePage {
  const more = rows.length > query.limit;
  const items = rows.slice(0, query.limit);
  const last = items.at(-1);
  return {
    items,
    next: more && last ? { value: last.sortValue, id: last.id } : null,
    fuzzy: false,
  };
}

/**
 * Typo tier (pg_trgm), docs/plan/02 "Evidence": one page, best match first, no cursor. It must stay a
 * separate statement from the full-text one: OR-ing the two defeats both indexes (122-134 ms measured).
 */
async function tierOne(query: BrowseQuery): Promise<BrowsePage> {
  const english = sql`coalesce(${media.titleEnglish}, '')`;
  const similarity = (title: SQL | typeof media.titleRomaji) =>
    sql`strict_word_similarity(${query.q}, ${title})`;
  const rows = await db().transaction(async (tx) => {
    await tx.execute(
      sql`SELECT set_config('pg_trgm.word_similarity_threshold', ${String(config.search.typoWordSimilarity)}, true)`,
    );
    return tx
      .select(CARD)
      .from(media)
      .where(
        and(
          ...baseConditions(query),
          sql`(${query.q} <% ${media.titleRomaji} OR ${query.q} <% ${media.titleEnglish})`,
        ),
      )
      .orderBy(
        sql`greatest(${similarity(media.titleRomaji)}, ${similarity(english)}) DESC`,
        sql`${media.popularity} DESC`,
        sql`${media.id} DESC`,
      )
      .limit(query.limit);
  });
  return { items: rows, next: null, fuzzy: true };
}

export async function browseMedia(query: BrowseQuery): Promise<BrowsePage> {
  if (!query.q) return tierZero(query, null);
  const tsquery = prefixTsQuery(query.q);
  if (!tsquery) return { items: [], next: null, fuzzy: false };
  const page = await tierZero(query, tsquery);
  // The typo tier answers only a first page that found nothing: later pages continue tier 0.
  return page.items.length || query.after ? page : tierOne(query);
}

/** Palette: the same tiers, a few rows per kind, anime first. */
export async function searchTop(
  q: string,
  options: { includeNsfw: boolean; perKind: number },
): Promise<MediaCard[]> {
  const kinds = ["anime", "manga"] as const;
  const pages = await Promise.all(
    kinds.map((kind) =>
      browseMedia({
        kind,
        q,
        formats: [],
        genreIds: [],
        statuses: [],
        sort: "popularity",
        includeNsfw: options.includeNsfw,
        limit: options.perKind,
      }),
    ),
  );
  return pages.flatMap((page) => page.items);
}

export async function listGenres() {
  return db().select().from(genre).orderBy(genre.name);
}

export interface MediaDetail {
  id: number;
  kind: MediaKind;
  format: MediaRow["format"];
  slug: string | null;
  titleRomaji: string;
  titleEnglish: string | null;
  titleNative: string | null;
  synonyms: string[];
  synopsis: string | null;
  status: MediaRow["status"];
  episodes: number | null;
  chapters: number | null;
  volumes: number | null;
  durationMin: number | null;
  season: MediaRow["season"];
  seasonYear: number | null;
  startDate: string | null;
  endDate: string | null;
  startYear: number | null;
  endYear: number | null;
  coverUrl: string | null;
  bannerUrl: string | null;
  trailerYoutubeId: string | null;
  malVideos: MediaVideo[] | null;
  streamingLinks: StreamingLink[] | null;
  coverColor: string | null;
  scoreDisplay: number | null;
  popularity: number;
  isNsfw: boolean;
  genres: { id: number; name: string; group: string }[];
  tags: { name: string; rank: number }[];
  orgs: { name: string; role: string }[];
  people: { name: string; role: string }[];
  /** Both stored directions, already translated to this title's point of view. */
  relations: { relation: Relation; media: MediaCard }[];
}

type RelationRow = { relation: Relation; reverse: boolean; media: MediaCard };

/** Visible to this viewer: public, and not nsfw unless they opted in. */
const visibleTo = (includeNsfw: boolean) =>
  and(
    eq(media.visibility, "public"),
    includeNsfw ? undefined : eq(media.isNsfw, false),
  );

// Drizzle prints a lone table's columns unqualified, which is ambiguous inside the correlated
// subqueries below (genre, organization and person all have an `id`): the outer row is spelled out.
const OUTER_ID = sql.raw(`"media"."id"`);
const OUTER_GENRES = sql.raw(`"media"."genre_ids"`);

/**
 * One statement for the whole detail page (docs/plan/07: no N+1). Every nested list is a correlated
 * json_agg; relations are stored once per pair, so both directions are read (docs/plan/02).
 */
export async function findMediaDetail(
  id: number,
  kind: MediaKind,
  options: { includeNsfw: boolean },
): Promise<MediaDetail | null> {
  const visible = options.includeNsfw
    ? sql`rel.visibility = 'public'`
    : sql`rel.visibility = 'public' AND NOT rel.is_nsfw`;
  const relationRows = (reverse: boolean) =>
    sql`SELECT json_build_object('relation', r.relation, 'reverse', ${reverse}::boolean, 'media', json_build_object(
          'id', rel.id, 'kind', rel.kind, 'format', rel.format, 'slug', rel.slug,
          'titleRomaji', rel.title_romaji, 'titleEnglish', rel.title_english,
          'coverUrl', rel.cover_url, 'coverColor', rel.cover_color,
          'scoreDisplay', rel.score_display, 'startYear', rel.start_year, 'status', rel.status)) AS j
        FROM media_relation r
        JOIN media rel ON rel.id = ${reverse ? sql`r.media_id` : sql`r.related_media_id`}
        WHERE ${reverse ? sql`r.related_media_id` : sql`r.media_id`} = ${OUTER_ID} AND ${visible}`;
  const [row] = await db()
    .select({
      id: media.id,
      kind: media.kind,
      format: media.format,
      slug: media.slug,
      titleRomaji: media.titleRomaji,
      titleEnglish: media.titleEnglish,
      titleNative: media.titleNative,
      synonyms: media.synonyms,
      synopsis: media.synopsis,
      status: media.status,
      episodes: media.episodes,
      chapters: media.chapters,
      volumes: media.volumes,
      durationMin: media.durationMin,
      season: media.season,
      seasonYear: media.seasonYear,
      startDate: media.startDate,
      endDate: media.endDate,
      startYear: media.startYear,
      endYear: media.endYear,
      coverUrl: media.coverUrl,
      bannerUrl: media.bannerUrl,
      trailerYoutubeId: media.trailerYoutubeId,
      malVideos: media.malVideos,
      streamingLinks: media.streamingLinks,
      coverColor: media.coverColor,
      scoreDisplay: media.scoreDisplay,
      popularity: media.popularity,
      isNsfw: media.isNsfw,
      genres: sql<MediaDetail["genres"]>`coalesce((
        SELECT json_agg(json_build_object('id', g.id, 'name', g.name, 'group', g."group") ORDER BY g.name)
        FROM ${genre} g WHERE g.id = ANY(${OUTER_GENRES})), '[]')`,
      tags: sql<MediaDetail["tags"]>`coalesce((
        SELECT json_agg(json_build_object('name', t.name, 'rank', mt.rank) ORDER BY mt.rank DESC, t.name)
        FROM ${mediaTag} mt JOIN tag t ON t.id = mt.tag_id WHERE mt.media_id = ${OUTER_ID}), '[]')`,
      orgs: sql<MediaDetail["orgs"]>`coalesce((
        SELECT json_agg(json_build_object('name', o.name, 'role', mo.role) ORDER BY o.name)
        FROM ${mediaOrg} mo JOIN organization o ON o.id = mo.org_id WHERE mo.media_id = ${OUTER_ID}), '[]')`,
      people: sql<MediaDetail["people"]>`coalesce((
        SELECT json_agg(json_build_object('name', p.name, 'role', mp.role) ORDER BY p.name)
        FROM ${mediaPerson} mp JOIN person p ON p.id = mp.person_id WHERE mp.media_id = ${OUTER_ID}), '[]')`,
      relationRows: sql<RelationRow[]>`coalesce((
        SELECT json_agg(x.j) FROM (${relationRows(false)} UNION ALL ${relationRows(true)}) x), '[]')`,
    })
    .from(media)
    .where(
      and(
        eq(media.id, id),
        eq(media.kind, kind),
        visibleTo(options.includeNsfw),
      ),
    );
  if (!row) return null;
  const { relationRows: stored, ...detail } = row;
  return { ...detail, relations: relationsFrom(stored) };
}

/**
 * Titles that feel like this one (docs/plan/05): cosine-style overlap of the tags both carry, genre
 * Jaccard and a little quality. Same kind, visible, and outside its franchise (everything reachable through relations). A title
 * without tags has none (tags are stored from rank 60 up, so a hit is a defining theme).
 */
export async function findSimilar(
  id: number,
  kind: MediaKind,
  options: { includeNsfw: boolean },
): Promise<MediaCard[]> {
  const c = config.similar;
  const visible = options.includeNsfw ? sql`TRUE` : sql`NOT m.is_nsfw`;
  const found = await db().execute(sql`
    WITH RECURSIVE franchise(id, depth) AS (
      SELECT ${id}::bigint, 0
      UNION
      SELECT CASE WHEN r.media_id = f.id THEN r.related_media_id ELSE r.media_id END, f.depth + 1
      FROM franchise f JOIN media_relation r ON r.media_id = f.id OR r.related_media_id = f.id
      WHERE f.depth < ${c.franchiseDepth}
    ), st AS (SELECT tag_id, rank FROM media_tag WHERE media_id = ${id}),
    total AS (SELECT sum(rank)::float AS n FROM st),
    agg AS (
      SELECT mt.media_id, sum(least(mt.rank, st.rank))::float AS shared
      FROM st JOIN media_tag mt ON mt.tag_id = st.tag_id AND mt.media_id <> ${id}
      GROUP BY mt.media_id ORDER BY shared DESC LIMIT ${c.tagPool}
    ), cand AS (
      SELECT a.media_id, a.shared FROM agg a JOIN media m ON m.id = a.media_id
      WHERE m.kind = ${kind} AND m.visibility = 'public' AND ${visible}
        AND m.status <> 'not_yet_released' AND m.score_display >= ${c.minScore}
        AND m.id NOT IN (SELECT id FROM franchise)
      ORDER BY a.shared DESC LIMIT ${c.rerankPool}
    )
    SELECT m.id::int AS id, m.kind, m.format, m.slug, m.title_romaji AS "titleRomaji", m.title_english AS "titleEnglish",
           m.cover_url AS "coverUrl", m.cover_color AS "coverColor", m.score_display::float8 AS "scoreDisplay",
           m.start_year AS "startYear", m.status
    FROM cand JOIN media m ON m.id = cand.media_id, total, media src
    WHERE src.id = ${id}
    ORDER BY ${c.weights.tag} * cand.shared / sqrt(total.n * (SELECT sum(rank) FROM media_tag WHERE media_id = m.id))
           + ${c.weights.genre} * cardinality(ARRAY(SELECT unnest(m.genre_ids) INTERSECT SELECT unnest(src.genre_ids)))::float
               / greatest(cardinality(ARRAY(SELECT unnest(m.genre_ids) UNION SELECT unnest(src.genre_ids))), 1)
           + ${c.weights.score} * m.score_display / 10 DESC, m.id
    LIMIT ${c.limit}`);
  return [...found] as unknown as MediaCard[];
}

function relationsFrom(rows: RelationRow[]): MediaDetail["relations"] {
  const seen = new Set<number>();
  return rows
    .map(({ relation, reverse, media: other }) => ({
      relation: reverse ? inverseRelation(relation) : relation,
      media: other,
    }))
    .sort(
      (a, b) =>
        RELATION_ORDER.indexOf(a.relation) -
          RELATION_ORDER.indexOf(b.relation) ||
        (a.media.startYear ?? 0) - (b.media.startYear ?? 0) ||
        a.media.id - b.media.id,
    )
    .filter(({ media: other }) => {
      // One row per title, under its most specific relation: a pair stored from both sides, or a
      // title AniList files as both side story and other, would otherwise list twice.
      if (seen.has(other.id)) return false;
      seen.add(other.id);
      return true;
    });
}
