import { eq, sql } from "drizzle-orm";
import { db } from "@/server/db/client";
import { malLink, user } from "@/server/db/schema";
import type { ListStatus } from "@/server/list/rules";

export async function findProfileUser(username: string) {
  const [row] = await db()
    .select({
      id: user.id,
      username: user.username,
      name: user.name,
      image: user.image,
      createdAt: user.createdAt,
      birthdate: user.birthdate,
      showAge: user.showAge,
      profilePublic: user.profilePublic,
      disabledAt: user.disabledAt,
    })
    .from(user)
    .where(eq(user.username, username));
  return row ?? null;
}

export async function findMalUsername(userId: string) {
  const [row] = await db()
    .select({ malUsername: malLink.malUsername })
    .from(malLink)
    .where(eq(malLink.userId, userId));
  return row?.malUsername ?? null;
}

export interface Privacy {
  profilePublic: boolean;
  showAge: boolean;
  /** `YYYY-MM-DD`, or null. */
  birthdate: string | null;
}

export async function findPrivacy(userId: string): Promise<Privacy | null> {
  const [row] = await db()
    .select({
      profilePublic: user.profilePublic,
      showAge: user.showAge,
      birthdate: user.birthdate,
    })
    .from(user)
    .where(eq(user.id, userId));
  return row ?? null;
}

export async function savePrivacy(userId: string, patch: Partial<Privacy>) {
  if (Object.keys(patch).length === 0) return;
  await db().update(user).set(patch).where(eq(user.id, userId));
}

export async function findRegion(userId: string) {
  const [row] = await db()
    .select({ region: user.region })
    .from(user)
    .where(eq(user.id, userId));
  return row?.region ?? null;
}

export async function saveRegion(userId: string, region: string | null) {
  await db().update(user).set({ region }).where(eq(user.id, userId));
}

export interface KindStats {
  total: number;
  perStatus: Partial<Record<ListStatus, number>>;
  /** Episodes (anime) or chapters (manga) with any progress. */
  progress: number;
  volumes: number;
  /** Σ(progress × minutes per episode) / 1440; anime only. */
  daysWatched: number;
  meanScore: number | null;
  /** Index 0 = score 1. */
  histogram: number[];
  topGenres: { name: string; n: number }[];
}

type StatsRow = {
  total: number;
  per_status: Record<string, number>;
  progress: number;
  volumes: number;
  days: number;
  mean: number | null;
  scores: Record<string, number>;
  genres: { name: string; n: number }[];
};

/**
 * One aggregate for one kind (docs/plan/04 §4.4): the user's entries are read once (a CTE referenced
 * several times is materialised) and every figure comes out of that one scan.
 */
export async function kindStats(
  userId: string,
  kind: "anime" | "manga",
  defaultEpisodeMinutes: number,
  topGenres: number,
  scoreMax: number,
): Promise<KindStats> {
  const [row] = await db().execute<StatsRow>(sql`
    WITH e AS (
      SELECT le.status, le.progress, le.progress_volumes, le.score, m.duration_min, m.genre_ids
      FROM list_entry le JOIN media m ON m.id = le.media_id
      WHERE le.user_id = ${userId} AND m.kind = ${kind}::media_kind
    )
    SELECT
      (SELECT count(*)::int FROM e) AS total,
      (SELECT coalesce(jsonb_object_agg(status, n), '{}') FROM (SELECT status, count(*)::int n FROM e GROUP BY status) s) AS per_status,
      (SELECT coalesce(sum(progress), 0)::int FROM e) AS progress,
      (SELECT coalesce(sum(progress_volumes), 0)::int FROM e) AS volumes,
      (SELECT coalesce(sum(progress::float8 * coalesce(duration_min, ${defaultEpisodeMinutes})) / 1440, 0) FROM e) AS days,
      (SELECT avg(score)::float8 FROM e WHERE score IS NOT NULL) AS mean,
      (SELECT coalesce(jsonb_object_agg(score, n), '{}') FROM (SELECT score, count(*)::int n FROM e WHERE score IS NOT NULL GROUP BY score) s) AS scores,
      (SELECT coalesce(jsonb_agg(jsonb_build_object('name', name, 'n', n) ORDER BY n DESC, name), '[]')
         FROM (SELECT g.name, count(*)::int n
               FROM e CROSS JOIN LATERAL unnest(e.genre_ids) AS gid
               JOIN genre g ON g.id = gid AND g."group" = 'genre'
               GROUP BY g.name ORDER BY n DESC, g.name LIMIT ${topGenres}) t) AS genres`);
  if (!row) throw new Error("stats aggregate returned no row");
  return {
    total: row.total,
    perStatus: row.per_status,
    progress: row.progress,
    volumes: row.volumes,
    daysWatched: row.days,
    meanScore: row.mean,
    histogram: Array.from(
      { length: scoreMax },
      (_, i) => row.scores[String(i + 1)] ?? 0,
    ),
    topGenres: row.genres,
  };
}
