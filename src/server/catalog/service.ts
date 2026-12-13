import { createHash } from "node:crypto";
import { config } from "@/config";
import { logger } from "@/lib/logger";
import type { FailedRecord, IdentityConflict } from "@/server/db/schema";
import type { ProviderBatch } from "@/server/providers/fetch";
import type {
  ExternalId,
  MediaFields,
  NormalizedMedia,
  Provider,
} from "@/server/providers/types";
import {
  addRunClampedDates,
  addRunFailed,
  type CatalogRepo,
  type Identity,
  type IdRow,
  analyzeMedia,
  inCatalogTransaction,
  insertImportRun,
  markFetched,
  type MediaRow,
  type MediaValues,
  rejectedValue,
  updateBayesScores,
} from "./repo";

// Identity resolution + hash-gated batch upsert, docs/plan/03-data-ingestion.md.

/** Owner rank (03, "Field ownership"): MAL first; the best-ranked provider with its own record writes the main fields. */
const OWNER_RANK: Provider[] = ["mal", "anilist", "offline_db"];
/** Fields a provider keeps whoever owns the title: AniList's apply wherever the title has an AniList ID. */
const EXCLUSIVE: Partial<Record<Provider, (keyof MediaFields)[]>> = {
  anilist: [
    "scoreAnilist",
    "streamingLinks",
    "popularity",
    "bannerUrl",
    "coverColor",
  ],
  mal: ["scoreMal", "malVideos"],
};
/** When MAL owns a title, its NULL here means unknown and no one else may fill it (03; Steel Ball Run). */
const MAL_FINAL: (keyof MediaFields)[] = [
  "episodes",
  "chapters",
  "volumes",
  "status",
  "endDate",
  "season",
  "seasonYear",
];

/** How one record may write its title (03, "Field ownership"). */
export interface RecordRole {
  owner: Provider;
  /** Writes the main fields and studios/authors/relations. */
  isOwner: boolean;
  /** Writes tags, genres and AniList's exclusive fields: the lowest-ID AniList record, else the owner. */
  isTagSource: boolean;
  /** The title has an AniList ID, so AniList's exclusive fields are AniList's alone. */
  hasAnilist: boolean;
}

/** A media row this batch resolves to: existing (mediaId set) or new (id allocated later). */
interface Target {
  mediaId: number | null;
  /** "provider:kind" → every external ID of that provider the media holds or this batch gives it. */
  slots: Map<string, Set<number>>;
  /** Providers that already have their own record (a hash) for this media. */
  hashed: Set<Provider>;
  /** The media's format and start year (null for a new media), for MAL's takeover guard. */
  format: string | null;
  startYear: number | null;
}
interface Plan {
  record: NormalizedMedia;
  target: Target;
  /** A MAL record that failed the takeover guard: it only fills, and MAL never counts as hashed here. */
  demoted: boolean;
}
interface Resolution {
  plans: Plan[];
  conflicts: { record: NormalizedMedia; targets: Target[] }[];
  /**
   * An AniList record whose MAL ID belongs to another title: its own row (existing, or new when it disagrees
   * with the MAL title), for Admin → Duplicates. The MAL title is the suggested keeper unless the own row
   * holds a MAL ID of its own (then it is two MAL entries, not a split).
   */
  splits: {
    record: NormalizedMedia;
    own: Target;
    mal: Target;
    suggestKeeper: boolean;
  }[];
  /** MAL records demoted by the takeover guard. */
  malMismatches: { record: NormalizedMedia; mediaId: number }[];
  skipped: number;
}

const newTarget = (mediaId: number | null): Target => ({
  mediaId,
  slots: new Map(),
  hashed: new Set(),
  format: null,
  startYear: null,
});
const slotKey = (id: { provider: Provider; kind: string }) =>
  `${id.provider}:${id.kind}`;
const idKey = (id: { provider: Provider; kind: string; id: number }) =>
  `${slotKey(id)}:${String(id.id)}`;
const addSlot = (target: Target, id: ExternalId) => {
  const held = target.slots.get(slotKey(id)) ?? new Set<number>();
  held.add(id.id);
  target.slots.set(slotKey(id), held);
};

const family = (format: string | null | undefined) =>
  format ? (config.catalog.formatFamilies[format] ?? format) : null;

/** MAL's takeover guard (03): same format family, start year within the tolerance; an unknown side passes. */
function agreesWithTitle(
  record: NormalizedMedia,
  title: { format: string | null; startYear: number | null },
): boolean {
  const a = family(record.fields.format);
  const b = family(title.format);
  if (a && b && a !== b) return false;
  const year = record.fields.startYear;
  return (
    year == null ||
    title.startYear == null ||
    Math.abs(year - title.startYear) <= config.catalog.takeoverYearTolerance
  );
}

/**
 * Pure (03, "Identity resolution"). MAL anchors identity: an AniList record whose MAL ID is held by a
 * title attaches to it, even beside another AniList ID. A record whose IDs point at two media is a
 * conflict, except when its own ID already has a row: it updates that row, and an AniList record naming
 * another title's MAL ID is recorded as a split for the admin. Nothing moves and nothing merges. Two MAL
 * IDs never meet on one title through a record. A MAL record that would first take over a title another
 * provider owns must agree with it (`agreesWithTitle`), else it is demoted to filling.
 */
export function resolveBatch(
  records: NormalizedMedia[],
  identities: Identity[],
): Resolution {
  const byMedia = new Map<number, Target>();
  const byKey = new Map<string, Target>();
  for (const row of identities) {
    let target = byMedia.get(row.mediaId);
    if (!target) {
      target = newTarget(row.mediaId);
      byMedia.set(row.mediaId, target);
    }
    target.format = row.format ?? target.format;
    target.startYear = row.startYear ?? target.startYear;
    if (row.hasHash) target.hashed.add(row.provider);
    // offline_db rows are hash slots keyed by media.id, never identities (02).
    if (row.provider === "offline_db") continue;
    const id = { provider: row.provider, kind: row.kind, id: row.externalId };
    addSlot(target, id);
    byKey.set(idKey(id), target);
  }

  const result: Resolution = {
    plans: [],
    conflicts: [],
    splits: [],
    malMismatches: [],
    skipped: 0,
  };
  const planned = new Set<Target>();
  for (const record of records) {
    let ids = record.externalIds.filter((id) => id.provider !== "offline_db");
    if (ids.length === 0) {
      result.skipped++;
      continue;
    }
    let hits = [...new Set(ids.flatMap((id) => byKey.get(idKey(id)) ?? []))];
    const own = ids
      .filter((id) => id.provider === record.provider)
      .flatMap((id) => byKey.get(idKey(id)) ?? [])[0];
    if (hits.length > 1 && own) {
      const foreign = ids.filter((id) => {
        const holder = byKey.get(idKey(id));
        return holder !== undefined && holder !== own;
      });
      const malHolder = foreign
        .filter((id) => id.provider === "mal")
        .flatMap((id) => byKey.get(idKey(id)) ?? [])[0];
      if (malHolder)
        result.splits.push({
          record,
          own,
          mal: malHolder,
          suggestKeeper: !own.slots.has(`mal:${record.kind}`),
        });
      ids = ids.filter((id) => !foreign.includes(id));
      hits = [own];
    }
    let target = hits[0] ?? newTarget(null);
    // Reached through its MAL ID, an AniList record may sit beside the title's other AniList IDs...
    let viaMal = ids.some(
      (id) => id.provider === "mal" && byKey.get(idKey(id)) === target,
    );
    // ...but only when it agrees with the title: a wrong idMal (S2 copying S1's) gets its own title and is
    // listed for the admin, so a user's import never folds two shows into one entry.
    const beside =
      viaMal &&
      record.provider === "anilist" &&
      (target.slots.get(`anilist:${record.kind}`)?.size ?? 0) > 0 &&
      !ids.some(
        (id) => id.provider === "anilist" && byKey.get(idKey(id)) === target,
      );
    if (beside && !agreesWithTitle(record, target)) {
      const mal = target;
      target = newTarget(null);
      ids = ids.filter((id) => id.provider !== "mal");
      viaMal = false;
      result.splits.push({ record, own: target, mal, suggestKeeper: true });
    }
    const clash = ids.some((id) => {
      const held = target.slots.get(slotKey(id));
      if (!held || held.has(id.id)) return false;
      return !(viaMal && id.provider === "anilist");
    });
    if (hits.length > 1 || clash) {
      result.conflicts.push({
        record,
        targets: hits.length > 1 ? hits : [target],
      });
      continue;
    }
    if (planned.has(target)) {
      const ownKey = recordKey(record).externalId;
      // The same record twice in one batch (batches hold one provider).
      if (
        result.plans.some(
          (p) =>
            p.target === target && recordKey(p.record).externalId === ownKey,
        )
      ) {
        result.skipped++;
        continue;
      }
      // Two new records for one new title: one id allocation per title, so the second waits for a later run.
      if (target.mediaId === null) {
        result.conflicts.push({ record, targets: [target] });
        continue;
      }
    }
    planned.add(target);
    const demoted =
      record.provider === "mal" &&
      target.mediaId !== null &&
      !target.hashed.has("mal") &&
      [...target.hashed].some((p) => p !== "mal") &&
      !agreesWithTitle(record, target);
    if (demoted && target.mediaId !== null)
      result.malMismatches.push({ record, mediaId: target.mediaId });
    for (const id of ids) {
      addSlot(target, id);
      byKey.set(idKey(id), target);
    }
    result.plans.push({ record, target, demoted });
  }
  return result;
}

const rankOf = (provider: Provider) => {
  const rank = OWNER_RANK.indexOf(provider);
  return rank === -1 ? OWNER_RANK.length : rank;
};

/**
 * Pure. The record's role once its own row is written: the owner is the best-ranked provider with a record
 * (a demoted MAL record isn't one); with several MAL IDs only the lowest one's record owns, and with several
 * AniList IDs only the lowest one's record is the tag source.
 */
export function roleOf({ record, target, demoted }: Plan): RecordRole {
  const lowest = (provider: Provider) => {
    const ids = target.slots.get(`${provider}:${record.kind}`);
    return ids?.size ? Math.min(...ids) : null;
  };
  const owner = [
    ...target.hashed,
    ...(demoted ? [] : [record.provider]),
  ].reduce<Provider>(
    (best, p) => (rankOf(p) < rankOf(best) ? p : best),
    demoted ? "offline_db" : record.provider,
  );
  const own = recordKey(record).externalId;
  // With several IDs of the owner's provider, only the lowest one's record owns (no flip-flopping facts).
  const isOwner =
    !demoted &&
    owner === record.provider &&
    (record.provider !== "mal" || own === lowest("mal")) &&
    (record.provider !== "anilist" || own === lowest("anilist"));
  const hasAnilist = lowest("anilist") !== null;
  return {
    owner,
    isOwner,
    isTagSource:
      record.provider === "anilist"
        ? own === lowest("anilist")
        : isOwner && !hasAnilist,
    hasAnilist,
  };
}

/** Stable JSON (sorted keys) → SHA-256. Adapters stay pure; the service hashes. */
export function hashRecord(record: NormalizedMedia): string {
  const stable = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(stable);
    if (value && typeof value === "object")
      return Object.fromEntries(
        Object.keys(value)
          .sort()
          .map((key) => [key, stable((value as Record<string, unknown>)[key])]),
      );
    return value;
  };
  return createHash("sha256")
    .update(JSON.stringify(stable(record)))
    .digest("hex");
}

export function slugify(title: string): string | null {
  const slug = title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return slug || null;
}

const IMPORT_DEFAULTS = { synonyms: [], popularity: 0, isNsfw: false };

/**
 * Pure (03, "Field ownership"). The owner overwrites every field it supplies, except AniList's exclusive
 * fields on a title with an AniList ID. Anyone else fills only NULLs (never a MAL owner's `MAL_FINAL` NULL),
 * plus its own exclusive fields (AniList's only from the tag source). Genres come from the tag source.
 * Synonyms are always merged.
 */
export function mergeMedia(
  record: NormalizedMedia,
  role: RecordRole,
  genreIds: number[] | undefined,
  existing?: MediaRow,
): Omit<MediaValues, "id"> {
  if (!existing) {
    const values = { ...IMPORT_DEFAULTS, ...record.fields };
    return {
      ...values,
      kind: record.kind,
      genreIds: genreIds ?? [],
      slug: values.titleRomaji ? slugify(values.titleRomaji) : null,
    };
  }
  const anilistOnly = EXCLUSIVE.anilist ?? [];
  const exclusive =
    record.provider === "anilist" && !role.isTagSource
      ? []
      : (EXCLUSIVE[record.provider] ?? []);
  const next: Record<string, unknown> = { ...existing };
  const malOwnOnly = EXCLUSIVE.mal ?? [];
  for (const key of Object.keys(record.fields) as (keyof MediaFields)[]) {
    // A MAL owner's empty descriptive field keeps what AniList filled (03); only MAL_FINAL NULLs are final.
    if (
      role.isOwner &&
      record.provider === "mal" &&
      record.fields[key] == null &&
      existing[key] != null &&
      !MAL_FINAL.includes(key) &&
      !malOwnOnly.includes(key)
    )
      continue;
    if (
      record.provider !== "anilist" &&
      role.hasAnilist &&
      anilistOnly.includes(key)
    )
      continue;
    if (role.owner === "mal" && !role.isOwner && MAL_FINAL.includes(key))
      continue;
    if (role.isOwner || exclusive.includes(key) || existing[key] == null)
      next[key] = record.fields[key];
  }
  next.synonyms = [
    ...new Set([...existing.synonyms, ...(record.fields.synonyms ?? [])]),
  ];
  if (genreIds && (role.isTagSource || existing.genreIds.length === 0))
    next.genreIds = genreIds;
  next.slug = slugify(String(next.titleRomaji));
  return next;
}

/** How notes and logs name a record: its own ID, or its first cross-ID (offline_db has none). */
function recordKey(record: NormalizedMedia) {
  const own =
    record.externalIds.find((id) => id.provider === record.provider) ??
    record.externalIds[0];
  return {
    provider: own?.provider ?? record.provider,
    kind: record.kind,
    externalId: own?.id ?? 0,
  };
}

/** The row that carries this record's hash: its own ID, or the offline_db slot keyed by media.id (02). */
function ownRow({ record, target }: Plan, mediaId: number): IdRow {
  if (record.provider === "offline_db")
    return {
      provider: "offline_db",
      kind: record.kind,
      externalId: mediaId,
      mediaId,
    };
  const own = record.externalIds.find((id) => id.provider === record.provider);
  if (!own)
    throw new Error(`${record.provider} record has no ${record.provider} ID`);
  return {
    provider: own.provider,
    kind: own.kind,
    externalId: own.id,
    mediaId: target.mediaId ?? mediaId,
  };
}

const sortedIds = (names: string[] | undefined, ids: Map<string, number>) =>
  names?.flatMap((name) => ids.get(name) ?? []).sort((a, b) => a - b);

type ChildKey = "tags" | "orgs" | "people" | "relations";

async function writeChildren(
  repo: CatalogRepo,
  plans: { plan: Plan; mediaId: number }[],
  keys: readonly ChildKey[],
) {
  const withKey = <K extends ChildKey>(key: K) =>
    plans.flatMap(({ plan, mediaId }) => {
      if (!keys.includes(key)) return [];
      const list = plan.record[key];
      return list ? [{ mediaId, list: list }] : [];
    });

  const tags = withKey("tags");
  if (tags.length) {
    const ids = await repo.ensureNamed(
      "tag",
      tags.flatMap((t) => t.list.map(({ name }) => ({ name }))),
    );
    await repo.replaceTags(
      tags.map((t) => t.mediaId),
      tags.flatMap(({ mediaId, list }) =>
        list.flatMap(({ name, rank }) => {
          const tagId = ids.get(name);
          return tagId ? [{ mediaId, tagId, rank }] : [];
        }),
      ),
    );
  }

  // shortcut: orgs and people match by name only (02); a renamed AniList entry with a known anilist_id is dropped
  // (ON CONFLICT on anilist_id). Match on anilist_id first if that ever shows up in import_run.
  const orgs = withKey("orgs");
  if (orgs.length) {
    const ids = await repo.ensureNamed(
      "organization",
      orgs.flatMap((o) =>
        o.list.map((x) => ({ name: x.name, anilist_id: x.anilistId ?? null })),
      ),
    );
    await repo.replaceOrgs(
      orgs.map((o) => o.mediaId),
      orgs.flatMap(({ mediaId, list }) =>
        list.flatMap(({ name, role }) => {
          const orgId = ids.get(name);
          return orgId ? [{ mediaId, orgId, role }] : [];
        }),
      ),
    );
  }

  const people = withKey("people");
  if (people.length) {
    const ids = await repo.ensureNamed(
      "person",
      people.flatMap((p) =>
        p.list.map((x) => ({ name: x.name, anilist_id: x.anilistId ?? null })),
      ),
    );
    await repo.replacePeople(
      people.map((p) => p.mediaId),
      people.flatMap(({ mediaId, list }) =>
        list.flatMap(({ name, role }) => {
          const personId = ids.get(name);
          return personId ? [{ mediaId, personId, role }] : [];
        }),
      ),
    );
  }

  // Written only when the target media exists (02); the later-imported side of a pair stores it.
  const relations = withKey("relations");
  if (relations.length) {
    const found = await repo.findMediaIds(
      relations.flatMap((r) => r.list.map((x) => x.target)),
    );
    const byKey = new Map(
      found.map((r) => [idKey({ ...r, id: r.externalId }), r.mediaId]),
    );
    await repo.replaceRelations(
      relations.map((r) => r.mediaId),
      relations.flatMap(({ mediaId, list }) =>
        list.flatMap(({ target, relation }) => {
          const relatedMediaId = byKey.get(idKey(target));
          return relatedMediaId && relatedMediaId !== mediaId
            ? [{ mediaId, relatedMediaId, relation }]
            : [];
        }),
      ),
    );
  }
}

export interface BatchResult {
  inserted: number;
  updated: number;
  skipped: number;
  conflicts: IdentityConflict[];
}

export function startImportRun(
  provider: Provider,
  kind: "catalog_seed" | "catalog_refresh",
  job?: string,
): Promise<number> {
  return insertImportRun(provider, kind, job);
}

/** One transaction per batch (≤ config.catalog.upsertBatchSize records, one provider). */
export async function upsertBatch(
  runId: number,
  records: NormalizedMedia[],
): Promise<BatchResult> {
  if (records.length > config.catalog.upsertBatchSize)
    throw new Error(
      `batch of ${String(records.length)} exceeds ${String(config.catalog.upsertBatchSize)}`,
    );
  if (new Set(records.map((r) => r.provider)).size > 1)
    throw new Error("a batch must hold records from one provider");

  const result = await inCatalogTransaction(async (repo) => {
    const keys: ExternalId[] = records.flatMap((r) => r.externalIds);
    const { plans, conflicts, splits, malMismatches, skipped } = resolveBatch(
      records,
      await repo.findIdentities(keys),
    );

    const fresh = plans.filter((p) => p.target.mediaId === null);
    const allocated = await repo.allocateMediaIds(fresh.length);
    fresh.forEach((plan, i) => (plan.target.mediaId = allocated[i] ?? null));
    const mediaIdOf = (plan: Plan) => {
      if (plan.target.mediaId === null)
        throw new Error("media id not allocated");
      return plan.target.mediaId;
    };

    const genreIds = await repo.ensureNamed(
      "genre",
      plans.flatMap((p) => p.record.genres ?? []),
    );
    const genresOf = (plan: Plan) =>
      sortedIds(
        plan.record.genres?.map((g) => g.name),
        genreIds,
      );

    await repo.insertMedia(
      fresh.map((plan) => ({
        id: mediaIdOf(plan),
        ...mergeMedia(plan.record, roleOf(plan), genresOf(plan)),
        kind: plan.record.kind,
      })),
    );

    const changedRows = await repo.upsertOwnIds(
      plans.map((plan) => ({
        ...ownRow(plan, mediaIdOf(plan)),
        // A demoted MAL record keeps no hash, so MAL never counts as having its own record there.
        hash: plan.demoted ? null : hashRecord(plan.record),
      })),
    );
    const changedKeys = new Set(
      changedRows.map((r) => idKey({ ...r, id: r.externalId })),
    );
    const changed = plans.filter((plan) => {
      const own = ownRow(plan, mediaIdOf(plan));
      // Without a hash a demoted record can't be compared, so it is merged again every time (a few titles).
      return (
        plan.demoted || changedKeys.has(idKey({ ...own, id: own.externalId }))
      );
    });

    await repo.insertCrossIds(
      changed.flatMap((plan) =>
        plan.record.externalIds
          .filter((id) => id.provider !== plan.record.provider)
          .map((id) => ({
            provider: id.provider,
            kind: id.kind,
            externalId: id.id,
            mediaId: mediaIdOf(plan),
          })),
      ),
    );

    const updated = changed.filter((plan) => !fresh.includes(plan));
    const rows = new Map(
      (await repo.findMedia(updated.map(mediaIdOf))).map((row) => [
        row.id,
        row,
      ]),
    );
    // Plans sharing a title (several AniList IDs) merge in turn, each onto the previous result.
    const current = new Map(rows);
    const written = new Map<number, Omit<MediaValues, "id">>();
    for (const plan of updated) {
      const existing = current.get(mediaIdOf(plan));
      if (!existing) continue;
      const next = mergeMedia(
        plan.record,
        roleOf(plan),
        genresOf(plan),
        existing,
      );
      current.set(existing.id, { ...existing, ...next });
      written.set(existing.id, next);
    }
    await repo.updateMedia(
      [...written].flatMap(([id, next]) => {
        const existing = rows.get(id);
        if (!existing) return [];
        const same = Object.keys(next).every(
          (key) =>
            JSON.stringify(next[key as keyof typeof next]) ===
            JSON.stringify(existing[key as keyof MediaRow]),
        );
        // A changed provider record can still leave the row as it was (e.g. a non-owner's popularity).
        return same ? [] : [{ ...next, id }];
      }),
    );

    const withIds = (keep: (role: RecordRole) => boolean) =>
      changed
        .filter((plan) => keep(roleOf(plan)))
        .map((plan) => ({ plan, mediaId: mediaIdOf(plan) }));
    await writeChildren(
      repo,
      withIds((r) => r.isTagSource),
      ["tags"],
    );
    await writeChildren(
      repo,
      withIds((r) => r.isOwner),
      ["orgs", "people", "relations"],
    );

    const identityConflicts = [
      ...conflicts.map(({ record, targets }): IdentityConflict => ({
        ...recordKey(record),
        mediaIds: targets.flatMap((t) =>
          t.mediaId === null ? [] : [t.mediaId],
        ),
      })),
      // Splits were applied to their own row; listed for Admin → Duplicates with the MAL title as keeper.
      ...splits.flatMap(({ record, own, mal, suggestKeeper }) =>
        own.mediaId === null || mal.mediaId === null
          ? []
          : [
              {
                ...recordKey(record),
                mediaIds: [mal.mediaId, own.mediaId],
                ...(suggestKeeper && { keepId: mal.mediaId }),
              } satisfies IdentityConflict,
            ],
      ),
    ];
    const stats = {
      inserted: fresh.length,
      updated: updated.length,
      skipped: skipped + conflicts.length + plans.length - changed.length,
    };
    await repo.addRunStats(
      runId,
      stats,
      identityConflicts,
      malMismatches.map(({ record, mediaId }) => ({
        malId: recordKey(record).externalId,
        mediaId,
      })),
    );
    return { ...stats, conflicts: identityConflicts };
  });

  for (const conflict of result.conflicts)
    logger.warn(
      { runId, ...conflict },
      conflict.keepId === undefined
        ? "catalog identity conflict: record skipped, not merged"
        : "catalog split: AniList entry of a MAL title has its own row, not merged",
    );
  return result;
}

/** After a seed or refresh (docs/plan/03): planner stats first, then the ranking score. Returns rows changed. */
export async function recomputeBayes(): Promise<number> {
  await analyzeMedia();
  const changed = await updateBayesScores(
    config.catalog.bayesPopularityPercentile,
  );
  logger.info({ changed }, "score_bayes recomputed");
  return changed;
}

/** What every import job gets (src/worker/jobs.ts): stop when aborted, and after about `limit` records. */
export interface ImportOptions {
  signal: AbortSignal;
  limit?: number;
}

/** The provider's own IDs of the records in a batch (cross-IDs excluded). */
export const ownIds = (batch: ProviderBatch): ExternalId[] =>
  batch.records.flatMap((r) =>
    r.externalIds.filter((id) => id.provider === r.provider),
  );

/**
 * upsertBatch; when Postgres rejects a value, again one record at a time, so a bad record fails alone and
 * the job goes on (03). Returns the rejected records. Any other error, or a batch whose every record is
 * rejected (something systemic, not a bad record), still fails the job.
 */
async function upsertEach(
  runId: number,
  records: NormalizedMedia[],
): Promise<FailedRecord[]> {
  try {
    await upsertBatch(runId, records);
    return [];
  } catch (err) {
    const error = rejectedValue(err);
    if (!error) throw err;
    logger.warn(
      { runId, records: records.length, error },
      "catalog batch rejected: retrying record by record",
    );
  }
  const rejected: FailedRecord[] = [];
  let lastErr: unknown;
  for (const record of records) {
    try {
      await upsertBatch(runId, [record]);
    } catch (err) {
      const error = rejectedValue(err);
      if (!error) throw err;
      lastErr = err;
      const key = recordKey(record);
      logger.error(
        { runId, ...key, error },
        "catalog record rejected: skipped",
      );
      rejected.push({ ...key, error });
    }
  }
  if (records.length > 1 && rejected.length === records.length)
    throw new Error("every record of the batch was rejected", {
      cause: lastErr,
    });
  return rejected;
}

/**
 * One provider batch into a run: upsert, note failed items and clamped dates, stamp fetched_at on
 * `fetched`. `badIds` (IDs the provider refused, 03) are noted as failed and stamped too.
 */
export async function importBatch(
  runId: number,
  batch: ProviderBatch,
  fetched: ExternalId[],
  badIds: FailedRecord[] = [],
) {
  const rejected = [
    ...badIds,
    ...(batch.records.length ? await upsertEach(runId, batch.records) : []),
  ];
  const failed = batch.failed + rejected.length;
  if (failed) await addRunFailed(runId, failed, rejected);
  const clamped = batch.records.flatMap((record) =>
    (record.clampedDates ?? []).map((date) => ({
      ...recordKey(record),
      ...date,
    })),
  );
  if (clamped.length)
    await addRunClampedDates(
      runId,
      clamped,
      config.catalog.clampedDateExamples,
    );
  await markFetched([
    ...fetched,
    ...badIds.flatMap(({ provider, kind, externalId }) =>
      kind ? [{ provider, kind, id: externalId }] : [],
    ),
  ]);
}
