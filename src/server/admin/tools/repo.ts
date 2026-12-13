import { sql } from "drizzle-orm";
import { config } from "@/config";
import { db } from "@/server/db/client";
import { insertAudit } from "../repo";

// Admin catalog tools (Phase 7b, 04 §4.2): duplicate groups, merge, custom entries, bulk-import checks.
// Raw SQL on purpose: the merge touches nine tables and needs each statement's row count.

export type LastJobRun = {
  name: string;
  state: string;
  startedAt: Date | null;
  completedAt: Date | null;
  error: string | null;
};

/** The newest pg-boss job of each queue (pg-boss keeps finished jobs until its retention deletes them). */
export async function lastJobRuns(names: readonly string[]) {
  const rows = await db().execute<
    Omit<LastJobRun, "startedAt" | "completedAt"> & {
      startedAt: string | null;
      completedAt: string | null;
    }
  >(sql`
    SELECT DISTINCT ON (name) name, state, started_on AS "startedAt", completed_on AS "completedAt",
      output->>'message' AS error
    FROM pgboss.job
    WHERE name = ANY(${`{${names.join(",")}}`}::text[])
    ORDER BY name, created_on DESC`);
  return rows.map((r): LastJobRun => ({
    ...r,
    startedAt: r.startedAt ? new Date(r.startedAt) : null,
    completedAt: r.completedAt ? new Date(r.completedAt) : null,
  }));
}

export type MediaCard = {
  id: number;
  kind: "anime" | "manga";
  format: string | null;
  titleRomaji: string;
  startYear: number | null;
  visibility: "public" | "private";
  owner: string | null;
  /** Lists holding the title. */
  listed: number;
  externalIds: { provider: string; externalId: number }[];
};

const cardSelect = sql`
  SELECT m.id::int AS id, m.kind, m.format, m.title_romaji AS "titleRomaji", m.start_year AS "startYear",
         m.visibility, u.username AS owner,
         (SELECT count(*)::int FROM list_entry l WHERE l.media_id = m.id) AS listed,
         coalesce((SELECT json_agg(json_build_object('provider', e.provider, 'externalId', e.external_id)
                                   ORDER BY e.provider, e.external_id)
                   FROM media_external_id e WHERE e.media_id = m.id), '[]'::json) AS "externalIds"
  FROM media m LEFT JOIN "user" u ON u.id = m.owner_id`;

const idList = (ids: number[]) =>
  sql.join(
    ids.map((id) => sql`${id}`),
    sql`, `,
  );

/** Every identity conflict the importers logged (03 rule 3), as sorted media-id sets, newest runs first. */
export async function conflictGroups(): Promise<
  { ids: number[]; keepId: number | null }[]
> {
  const rows = await db().execute<{ ids: number[]; keepId: number | null }>(sql`
    SELECT c->'mediaIds' AS ids, (c->>'keepId')::int AS "keepId"
    FROM (SELECT id, notes FROM import_run WHERE jsonb_typeof(notes->'conflicts') = 'array'
          ORDER BY id DESC LIMIT ${config.admin.duplicateGroupsScanned}) r,
      jsonb_array_elements(r.notes->'conflicts') c
    ORDER BY r.id DESC`);
  return [...rows];
}

/** MAL records the takeover guard demoted (docs/plan/03) and still not owners, newest first, over the same recent runs. */
export async function malMismatches(): Promise<
  { mediaId: number; malId: number }[]
> {
  const rows = await db().execute<{ mediaId: number; malId: number }>(sql`
    SELECT (x->>'mediaId')::int AS "mediaId", (x->>'malId')::int AS "malId"
    FROM (SELECT id, notes FROM import_run WHERE jsonb_typeof(notes->'malMismatches') = 'array'
          ORDER BY id DESC LIMIT ${config.admin.duplicateGroupsScanned}) r,
      jsonb_array_elements(r.notes->'malMismatches') x
    WHERE EXISTS (SELECT 1 FROM media_external_id e
                  WHERE e.provider = 'mal' AND e.external_id = (x->>'malId')::int
                    AND e.media_id = (x->>'mediaId')::bigint AND e.source_hash IS NULL)
    ORDER BY r.id DESC`);
  return [...rows];
}

export async function mediaCards(ids: number[]): Promise<MediaCard[]> {
  if (ids.length === 0) return [];
  return [
    ...(await db().execute<MediaCard>(
      sql`${cardSelect} WHERE m.id IN (${idList(ids)}) ORDER BY m.id`,
    )),
  ];
}

/** Users' private titles, newest first (keyset on id): `pageSize + 1` rows. */
export async function customPage(before?: number): Promise<MediaCard[]> {
  const after = before === undefined ? sql`` : sql`AND m.id < ${before}`;
  return [
    ...(await db().execute<MediaCard>(sql`${cardSelect}
      WHERE m.visibility = 'private' ${after}
      ORDER BY m.id DESC LIMIT ${config.admin.pageSize + 1}`)),
  ];
}

export type MergeOutcome =
  | { ok: true; moved: number; dropped: number }
  | {
      ok: false;
      error: "not_found" | "kind_mismatch" | "keep_private" | "same";
    };

/**
 * Folds `dropId` into `keepId` in one transaction: lists, recommendations, external IDs and the
 * tag/org/person/relation links move over (the keeper's own rows win a clash), then the loser is deleted.
 * A user who listed both keeps the keeper's entry; `dropped` counts those.
 */
export async function mergeMedia(
  keepId: number,
  dropId: number,
  actorId: string,
): Promise<MergeOutcome> {
  if (keepId === dropId) return { ok: false, error: "same" };
  return db().transaction(async (tx) => {
    const rows = await tx.execute<{
      id: number;
      kind: string;
      visibility: string;
      title: string;
    }>(sql`SELECT id::int, kind, visibility, title_romaji AS title FROM media
           WHERE id IN (${keepId}, ${dropId}) ORDER BY id FOR UPDATE`);
    const keep = rows.find((r) => r.id === keepId);
    const drop = rows.find((r) => r.id === dropId);
    if (!keep || !drop) return { ok: false, error: "not_found" } as const;
    if (keep.kind !== drop.kind)
      return { ok: false, error: "kind_mismatch" } as const;
    if (keep.visibility !== "public")
      return { ok: false, error: "keep_private" } as const;

    const moved = (
      await tx.execute(sql`UPDATE list_entry SET media_id = ${keepId}
        WHERE media_id = ${dropId}
          AND user_id NOT IN (SELECT user_id FROM list_entry WHERE media_id = ${keepId})`)
    ).count;
    const dropped = (
      await tx.execute(sql`DELETE FROM list_entry WHERE media_id = ${dropId}`)
    ).count;
    await tx.execute(
      sql`UPDATE rec_item SET media_id = ${keepId} WHERE media_id = ${dropId}`,
    );
    await tx.execute(sql`INSERT INTO rec_feedback (user_id, media_id, kind, created_at)
      SELECT user_id, ${keepId}, kind, created_at FROM rec_feedback WHERE media_id = ${dropId}
      ON CONFLICT DO NOTHING`);
    await tx.execute(
      sql`UPDATE media_external_id SET media_id = ${keepId}, updated_at = now() WHERE media_id = ${dropId}`,
    );
    await tx.execute(sql`INSERT INTO media_tag (media_id, tag_id, rank)
      SELECT ${keepId}, tag_id, rank FROM media_tag WHERE media_id = ${dropId} ON CONFLICT DO NOTHING`);
    await tx.execute(sql`INSERT INTO media_org (media_id, org_id, role)
      SELECT ${keepId}, org_id, role FROM media_org WHERE media_id = ${dropId} ON CONFLICT DO NOTHING`);
    await tx.execute(sql`INSERT INTO media_person (media_id, person_id, role)
      SELECT ${keepId}, person_id, role FROM media_person WHERE media_id = ${dropId} ON CONFLICT DO NOTHING`);
    await tx.execute(sql`INSERT INTO media_relation (media_id, related_media_id, relation)
      SELECT ${keepId}, related_media_id, relation FROM media_relation
      WHERE media_id = ${dropId} AND related_media_id <> ${keepId} ON CONFLICT DO NOTHING`);
    await tx.execute(sql`INSERT INTO media_relation (media_id, related_media_id, relation)
      SELECT media_id, ${keepId}, relation FROM media_relation
      WHERE related_media_id = ${dropId} AND media_id <> ${keepId} ON CONFLICT DO NOTHING`);
    await tx.execute(sql`DELETE FROM media WHERE id = ${dropId}`);
    await insertAudit(
      {
        actorId,
        action: "merge",
        entity: "media",
        entityId: String(keepId),
        diff: {
          merged: [`#${String(dropId)} ${drop.title}`, `#${String(keepId)}`],
          listsMoved: [0, moved],
          listsDropped: [0, dropped],
        },
      },
      tx,
    );
    return { ok: true, moved, dropped } as const;
  });
}

/** A user's private title becomes a public one; their list entries keep pointing at it. */
export async function promoteMedia(id: number, actorId: string) {
  return db().transaction(async (tx) => {
    const [row] = await tx.execute<{ title: string }>(sql`
      SELECT title_romaji AS title FROM media WHERE id = ${id} AND visibility = 'private' FOR UPDATE`);
    if (!row) return false;
    await tx.execute(sql`UPDATE media SET visibility = 'public', owner_id = NULL, updated_at = now()
      WHERE id = ${id}`);
    await insertAudit(
      {
        actorId,
        action: "promote",
        entity: "media",
        entityId: String(id),
        diff: {
          visibility: ["private", "public"],
          title: [row.title, row.title],
        },
      },
      tx,
    );
    return true;
  });
}

/** Public titles already holding one of these (kind, lowercase romaji title) pairs: bulk import's duplicate check. */
export async function existingTitles(
  pairs: { kind: string; title: string }[],
): Promise<{ id: number; kind: string; title: string }[]> {
  if (pairs.length === 0) return [];
  return [
    ...(await db().execute<{ id: number; kind: string; title: string }>(sql`
      SELECT m.id::int AS id, m.kind, lower(m.title_romaji) AS title
      FROM media m
      JOIN jsonb_to_recordset(${JSON.stringify(pairs)}::jsonb) AS p(kind text, title text)
        ON m.kind::text = p.kind AND lower(m.title_romaji) = p.title
      WHERE m.visibility = 'public'`)),
  ];
}
