import { and, eq, inArray, lte, sql, type SQL } from "drizzle-orm";
import { db } from "@/server/db/client";
import {
  genre,
  recBatch,
  recCooldown,
  recFeedback,
  recItem,
  recPreference,
  type recSection,
} from "@/server/db/schema";
import type { MediaCard } from "@/server/catalog/repo";
import type { ListStatus } from "@/server/list/rules";

export type RecSection = (typeof recSection.enumValues)[number];

export type RecPreferenceRow = Omit<
  typeof recPreference.$inferSelect,
  "userId" | "updatedAt"
>;

export async function findPreference(
  userId: string,
): Promise<RecPreferenceRow | null> {
  const [row] = await db()
    .select({
      includeGenreIds: recPreference.includeGenreIds,
      excludeGenreIds: recPreference.excludeGenreIds,
      minScore: recPreference.minScore,
      formats: recPreference.formats,
      includeNsfw: recPreference.includeNsfw,
    })
    .from(recPreference)
    .where(eq(recPreference.userId, userId));
  return row ?? null;
}

export async function upsertPreference(
  userId: string,
  prefs: RecPreferenceRow,
) {
  await db()
    .insert(recPreference)
    .values({ userId, ...prefs })
    .onConflictDoUpdate({
      target: recPreference.userId,
      set: { ...prefs, updatedAt: sql`now()` },
    });
}

export async function findGenreNames(
  genreIds: number[],
): Promise<Map<number, string>> {
  if (genreIds.length === 0) return new Map();
  const rows = await db()
    .select({ id: genre.id, name: genre.name })
    .from(genre)
    .where(inArray(genre.id, genreIds));
  return new Map(rows.map((r) => [r.id, r.name]));
}

/** The subset of `ids` that are genres. */
export async function existingGenreIds(ids: number[]): Promise<number[]> {
  if (ids.length === 0) return [];
  const rows = await db()
    .select({ id: genre.id })
    .from(genre)
    .where(inArray(genre.id, ids));
  return rows.map((r) => r.id);
}

// Recommendation reads (docs/plan/05). Ids are validated numbers, so they travel as one array literal.
const ids = (values: number[]) => `{${values.join(",")}}`;

type Kind = "anime" | "manga";

/** Studios make anime; authors (story, story_art) make manga (05: S[studio or author]). */
const creatorsOf = (kind: Kind, mediaId: SQL) =>
  kind === "anime"
    ? sql`SELECT o.id::int AS id, o.name FROM media_org mo JOIN organization o ON o.id = mo.org_id
          WHERE mo.media_id = ${mediaId} AND mo.role = 'animation_studio'`
    : sql`SELECT p.id::int AS id, p.name FROM media_person mp JOIN person p ON p.id = mp.person_id
          WHERE mp.media_id = ${mediaId} AND mp.role IN ('story', 'story_art')`;

export interface TasteRow {
  mediaId: number;
  title: string;
  status: ListStatus;
  score: number | null;
  updatedAt: Date;
  genreIds: number[];
  tags: [number, number][];
  creators: number[];
}

/** Every list entry of one kind with its features, one statement (no N+1). */
export async function tasteEntries(
  userId: string,
  kind: Kind,
): Promise<TasteRow[]> {
  const rows = await db().execute<
    Omit<TasteRow, "updatedAt"> & { updatedAt: string }
  >(sql`
    SELECT le.media_id::int AS "mediaId", m.title_romaji AS title, le.status, le.score,
      le.updated_at AS "updatedAt", m.genre_ids::int[] AS "genreIds",
      coalesce((SELECT json_agg(json_build_array(mt.tag_id::int, mt.rank)) FROM media_tag mt
                WHERE mt.media_id = m.id), '[]') AS tags,
      coalesce((SELECT json_agg(c.id) FROM (${creatorsOf(kind, sql`m.id`)}) c), '[]') AS creators
    FROM list_entry le JOIN media m ON m.id = le.media_id
    WHERE le.user_id = ${userId} AND m.kind = ${kind}::media_kind`);
  return rows.map((r) => ({ ...r, updatedAt: new Date(r.updatedAt) }));
}

export interface CandidateQuery {
  userId: string;
  kind: Kind;
  minScore: number;
  includeGenreIds: number[];
  excludeGenreIds: number[];
  formats: string[];
  includeNsfw: boolean;
  recentlyShown: number[];
  limit: number;
}

export type CandidateRow = {
  id: number;
  title: string;
  genreIds: number[];
  scoreBayes: number;
  scoreDisplay: number;
  popularity: number;
  planned: boolean;
  heroReady: boolean;
};

const CANDIDATE_COLUMNS = sql`
  m.id::int AS id, m.title_romaji AS title, m.genre_ids::int[] AS "genreIds",
  m.score_bayes::float8 AS "scoreBayes", m.score_display::float8 AS "scoreDisplay",
  m.popularity, (le.status IS NOT NULL) AS planned,
  (m.cover_url IS NOT NULL AND m.synopsis IS NOT NULL) AS "heroReady"`;

/** Step 2's hard filters (05), shared by the taste pool and the surprise draw. */
function candidateFrom(q: CandidateQuery) {
  return sql`
    FROM media m
    LEFT JOIN list_entry le ON le.user_id = ${q.userId} AND le.media_id = m.id
    WHERE m.kind = ${q.kind}::media_kind AND m.visibility = 'public'
      AND m.status <> 'not_yet_released'
      AND m.score_display >= ${q.minScore}
      AND m.score_bayes IS NOT NULL
      ${q.includeGenreIds.length ? sql`AND m.genre_ids && ${ids(q.includeGenreIds)}::smallint[]` : sql``}
      ${q.excludeGenreIds.length ? sql`AND NOT (m.genre_ids && ${ids(q.excludeGenreIds)}::smallint[])` : sql``}
      ${q.formats.length ? sql`AND m.format = ANY(${`{${q.formats.join(",")}}`}::media_format[])` : sql``}
      ${q.includeNsfw ? sql`` : sql`AND NOT m.is_nsfw`}
      AND (le.status IS NULL OR le.status IN ('planning', 'paused'))
      AND NOT EXISTS (SELECT 1 FROM rec_feedback f WHERE f.user_id = ${q.userId} AND f.media_id = m.id)
      ${q.recentlyShown.length ? sql`AND m.id <> ALL(${ids(q.recentlyShown)}::bigint[])` : sql``}`;
}

/** Step 2: the hard filters in one indexed statement, best community rank first. */
export async function findCandidates(
  q: CandidateQuery,
): Promise<CandidateRow[]> {
  return db().execute<CandidateRow>(sql`
    SELECT ${CANDIDATE_COLUMNS} ${candidateFrom(q)}
    ORDER BY m.score_bayes DESC NULLS LAST
    LIMIT ${q.limit}`);
}

/**
 * Surprise picks (05): the same hard filters over the whole catalog, minus `excludeIds`, in an order
 * seeded by `seed` (the batch id), so a stored batch rebuilds the same way.
 */
export async function findSurprises(
  q: CandidateQuery & { seed: number; excludeIds: number[] },
): Promise<CandidateRow[]> {
  return db().execute<CandidateRow>(sql`
    SELECT ${CANDIDATE_COLUMNS} ${candidateFrom(q)}
      ${q.excludeIds.length ? sql`AND m.id <> ALL(${ids(q.excludeIds)}::bigint[])` : sql``}
    ORDER BY md5(m.id::text || ':' || ${q.seed}::text)
    LIMIT ${q.limit}`);
}

export type FeatureRow = {
  id: number;
  tags: [number, number][];
  creators: { id: number; name: string }[];
};

/** Tags and creators for the candidates, one statement. */
export async function findFeatures(
  mediaIds: number[],
  kind: Kind,
): Promise<FeatureRow[]> {
  if (mediaIds.length === 0) return [];
  return db().execute<FeatureRow>(sql`
    SELECT x.id::int AS id,
      coalesce((SELECT json_agg(json_build_array(mt.tag_id::int, mt.rank)) FROM media_tag mt
                WHERE mt.media_id = x.id), '[]') AS tags,
      coalesce((SELECT json_agg(c) FROM (${creatorsOf(kind, sql`x.id`)}) c), '[]') AS creators
    FROM unnest(${ids(mediaIds)}::bigint[]) AS x(id)`);
}

export type PrequelRow = { startId: number; id: number; depth: number };

/** Each id's prequel chain (both stored directions), up to `maxDepth` hops back. */
export async function findPrequels(
  mediaIds: number[],
  maxDepth: number,
): Promise<PrequelRow[]> {
  if (mediaIds.length === 0) return [];
  return db().execute<PrequelRow>(sql`
    WITH RECURSIVE chain(start_id, id, depth) AS (
      SELECT x, x, 0 FROM unnest(${ids(mediaIds)}::bigint[]) AS x
      UNION
      SELECT c.start_id, p.prev, c.depth + 1
      FROM chain c CROSS JOIN LATERAL (
        SELECT r.related_media_id AS prev FROM media_relation r
        WHERE r.media_id = c.id AND r.relation = 'prequel'
        UNION
        SELECT r.media_id FROM media_relation r
        WHERE r.related_media_id = c.id AND r.relation = 'sequel'
      ) p
      WHERE c.depth < ${maxDepth}
    )
    SELECT start_id::int AS "startId", id::int AS id, min(depth) AS depth
    FROM chain WHERE depth > 0 AND id <> start_id GROUP BY start_id, id`);
}

/** Which of `mediaIds` the user has completed. */
export async function findCompleted(
  userId: string,
  mediaIds: number[],
): Promise<number[]> {
  if (mediaIds.length === 0) return [];
  const rows = await db().execute<{ id: number }>(sql`
    SELECT media_id::int AS id FROM list_entry
    WHERE user_id = ${userId} AND status = 'completed'
      AND media_id = ANY(${ids(mediaIds)}::bigint[])`);
  return rows.map((r) => r.id);
}

/** Media shown in the user's last `batches` batches of a section (05, freshness). */
export async function findRecentlyShown(
  userId: string,
  section: RecSection,
  batches: number,
): Promise<number[]> {
  const rows = await db().execute<{ id: number }>(sql`
    SELECT DISTINCT i.media_id::int AS id FROM rec_item i
    WHERE i.batch_id IN (SELECT b.id FROM rec_batch b WHERE b.user_id = ${userId} AND b.section = ${section}::rec_section
                         ORDER BY b.created_at DESC LIMIT ${batches})`);
  return rows.map((r) => r.id);
}

export type RewatchRow = {
  id: number;
  score: number | null;
  scoreDisplay: number | null;
  finishedAt: string;
  sequelTitle: string | null;
};

/**
 * The Rewatch / Reread pool (05): completed, not being repeated, finished (else last touched) before
 * `recentDays` ago, under exclude genres, formats and NSFW. Min score is the user's own score; an unscored
 * title uses the community score, except in `sideFormats` (a NULL score never passes).
 */
export async function findRewatchPool(q: {
  userId: string;
  kind: Kind;
  minScore: number;
  excludeGenreIds: number[];
  formats: string[];
  includeNsfw: boolean;
  recentDays: number;
  sideFormats: readonly string[];
}): Promise<RewatchRow[]> {
  return db().execute<RewatchRow>(sql`
    SELECT m.id::int AS id, le.score, m.score_display::float8 AS "scoreDisplay",
      coalesce(le.finished_at::timestamptz, le.updated_at) AS "finishedAt",
      (SELECT s.title_romaji
       -- Only true sequels (either stored direction): a side story or extra isn't "season 2".
       FROM (SELECT r.related_media_id AS id FROM media_relation r
             WHERE r.media_id = m.id AND r.relation = 'sequel'
             UNION
             SELECT r.media_id FROM media_relation r
             WHERE r.related_media_id = m.id AND r.relation = 'prequel') rel
       JOIN media s ON s.id = rel.id
       WHERE s.kind = m.kind AND s.status IN ('releasing', 'not_yet_released')
       ORDER BY s.start_date NULLS LAST, s.id LIMIT 1) AS "sequelTitle"
    FROM list_entry le JOIN media m ON m.id = le.media_id
    WHERE le.user_id = ${q.userId} AND m.kind = ${q.kind}::media_kind
      AND le.status = 'completed' AND NOT le.is_repeating
      AND coalesce(le.finished_at, le.updated_at::date) < current_date - ${q.recentDays}::int
      AND coalesce(le.score, CASE WHEN m.format = ANY(${`{${q.sideFormats.join(",")}}`}::media_format[])
                                  THEN NULL ELSE m.score_display END) >= ${q.minScore}
      ${q.excludeGenreIds.length ? sql`AND NOT (m.genre_ids && ${ids(q.excludeGenreIds)}::smallint[])` : sql``}
      ${q.formats.length ? sql`AND m.format = ANY(${`{${q.formats.join(",")}}`}::media_format[])` : sql``}
      ${q.includeNsfw ? sql`` : sql`AND NOT m.is_nsfw`}`);
}

export type RecTx = Parameters<
  Parameters<ReturnType<typeof db>["transaction"]>[0]
>[0];

export function inRecTransaction<T>(fn: (tx: RecTx) => Promise<T>) {
  return db().transaction(fn);
}

export async function insertBatch(
  tx: RecTx,
  batch: {
    userId: string;
    section: RecSection;
    algoVersion: number;
    prefsSnapshot: unknown;
  },
): Promise<number> {
  const [row] = await tx
    .insert(recBatch)
    .values(batch)
    .returning({ id: recBatch.id });
  if (!row) throw new Error("rec_batch insert returned nothing");
  return row.id;
}

export async function insertItems(
  tx: RecTx,
  batchId: number,
  picks: { mediaId: number; score: number; reasons: unknown }[],
) {
  await tx
    .insert(recItem)
    .values(picks.map((p, i) => ({ batchId, rank: i + 1, ...p })));
}

/** While the claim says "cooling down", when it ends. */
export async function findNextAvailable(
  tx: RecTx,
  userId: string,
  section: RecSection,
): Promise<Date | null> {
  const [row] = await tx
    .select({ next: recCooldown.nextAvailableAt })
    .from(recCooldown)
    .where(
      and(eq(recCooldown.userId, userId), eq(recCooldown.section, section)),
    );
  return row?.next ?? null;
}

/** True when the user has generated before and at least one section's cooldown has ended. */
export async function hasReadySection(userId: string): Promise<boolean> {
  const rows = await db()
    .select({ one: sql<number>`1` })
    .from(recCooldown)
    .where(
      and(
        eq(recCooldown.userId, userId),
        lte(recCooldown.nextAvailableAt, sql`now()`),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export type RecCardRow = MediaCard & {
  rank: number;
  reasons: unknown;
  bannerUrl: string | null;
  synopsis: string | null;
  genreIds: number[];
};

export type SectionRow = {
  section: RecSection;
  nextAvailableAt: string | null;
  createdAt: string | null;
  items: RecCardRow[];
};

/**
 * /discover in one indexed read (05): per section, the cooldown and the latest batch with its media,
 * minus titles marked "not interested" since.
 */
export async function findSections(
  userId: string,
  sections: RecSection[],
): Promise<SectionRow[]> {
  return db().execute<SectionRow>(sql`
    SELECT s.section, c.next_available_at AS "nextAvailableAt", b.created_at AS "createdAt",
      coalesce((
        SELECT json_agg(json_build_object(
          'rank', i.rank, 'reasons', i.reasons, 'id', m.id, 'kind', m.kind, 'format', m.format,
          'slug', m.slug, 'titleRomaji', m.title_romaji, 'titleEnglish', m.title_english,
          'coverUrl', m.cover_url, 'coverColor', m.cover_color, 'bannerUrl', m.banner_url,
          'synopsis', m.synopsis, 'scoreDisplay', m.score_display::float8, 'startYear', m.start_year,
          'status', m.status, 'genreIds', m.genre_ids) ORDER BY i.rank)
        FROM rec_item i JOIN media m ON m.id = i.media_id
        WHERE i.batch_id = b.id
          AND NOT EXISTS (SELECT 1 FROM rec_feedback f WHERE f.user_id = ${userId} AND f.media_id = i.media_id)
      ), '[]') AS items
    FROM unnest(${`{${sections.join(",")}}`}::rec_section[]) WITH ORDINALITY AS s(section, ord)
    LEFT JOIN rec_cooldown c ON c.user_id = ${userId} AND c.section = s.section
    LEFT JOIN LATERAL (
      SELECT b.id, b.created_at FROM rec_batch b
      WHERE b.user_id = ${userId} AND b.section = s.section
      ORDER BY b.created_at DESC LIMIT 1
    ) b ON true
    ORDER BY s.ord`);
}

export async function hasAnyBatch(userId: string): Promise<boolean> {
  const [row] = await db()
    .select({ id: recBatch.id })
    .from(recBatch)
    .where(eq(recBatch.userId, userId))
    .limit(1);
  return row !== undefined;
}

/** List entries of one kind, counted up to `cap` (cold start only needs to know "fewer than"). */
export async function countEntries(
  userId: string,
  kind: Kind,
  cap: number,
): Promise<number> {
  const [row] = await db().execute<{ n: number }>(sql`
    SELECT count(*)::int AS n FROM (
      SELECT 1 FROM list_entry le JOIN media m ON m.id = le.media_id
      WHERE le.user_id = ${userId} AND m.kind = ${kind}::media_kind LIMIT ${cap}) e`);
  return row?.n ?? 0;
}

export async function insertFeedback(userId: string, mediaId: number) {
  await db()
    .insert(recFeedback)
    .values({ userId, mediaId })
    .onConflictDoNothing();
}

export async function deleteFeedback(userId: string, mediaId: number) {
  await db()
    .delete(recFeedback)
    .where(
      and(eq(recFeedback.userId, userId), eq(recFeedback.mediaId, mediaId)),
    );
}

/** Every user's batches past the newest `keep` per section (rec_item cascades). */
export async function pruneBatches(keep: number): Promise<number> {
  const rows = await db().execute<{ id: number }>(sql`
    DELETE FROM rec_batch b
    USING (SELECT id, row_number() OVER (PARTITION BY user_id, section ORDER BY created_at DESC, id DESC) AS n
           FROM rec_batch) r
    WHERE b.id = r.id AND r.n > ${keep}
    RETURNING b.id`);
  return rows.length;
}
