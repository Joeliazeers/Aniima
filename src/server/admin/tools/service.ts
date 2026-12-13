import { config } from "@/config";
import { logger } from "@/lib/logger";
import { nodeEnv } from "@/lib/env";
import { allGenres } from "@/server/catalog/browse-service";
import { slugify } from "@/server/catalog/service";
import { sendCatalogJob } from "@/server/jobs/queue";
import { insertAudit } from "../repo";
import * as mediaRepo from "../media/repo";
import { parseBulk, validateBulk, type BulkError } from "./bulk";
import * as repo from "./repo";

// Admin catalog tools (Phase 7b). Callers are actions that already passed requireAdmin().

export type { MediaCard } from "./repo";

// ---- Jobs ----

/** Jobs the admin may start by hand. `importer` ones call providers, so only prod runs them (CLAUDE.md). */
const ADMIN_JOBS = [
  {
    name: "catalog_seasonal",
    label: "Seasonal import",
    hint: "This season and the next from AniList; new titles and changed ones.",
    importer: true,
  },
  {
    name: "catalog_refresh_releasing",
    label: "Refresh releasing",
    hint: "Everything still airing or publishing, from AniList and MAL.",
    importer: true,
  },
  {
    name: "catalog_refresh_finished",
    label: "Refresh finished",
    hint: "The weekly slice of finished titles, oldest fetch first.",
    importer: true,
  },
  {
    name: "catalog_seed_offline",
    label: "Full re-seed: offline-DB",
    hint: "Reads the whole offline database (about 5 minutes). Only rewrites what changed.",
    importer: true,
    heavy: true,
  },
  {
    name: "catalog_seed_anilist",
    label: "Full re-seed: AniList sweep",
    hint: "Sweeps every AniList ID at the rate limit: hours. Resumes an unfinished sweep.",
    importer: true,
    heavy: true,
  },
  {
    name: "recompute_bayes",
    label: "Recompute Bayes scores",
    hint: "Rewrites score_bayes for both kinds. Seconds.",
  },
] as const;

/** Admin → Jobs: each job's schedule and its newest run. */
export async function jobStatuses() {
  const runs = new Map(
    (await repo.lastJobRuns(ADMIN_JOBS.map((j) => j.name))).map((r) => [
      r.name,
      r,
    ]),
  );
  const cron: Record<string, string | undefined> = config.worker.cron;
  return ADMIN_JOBS.map((job) => ({
    ...job,
    cron: cron[job.name] ?? null,
    last: runs.get(job.name) ?? null,
  }));
}

export type RunJobResult =
  | { ok: true; queued: boolean }
  | { ok: false; error: "unknown" | "dev" | "unavailable" };

export async function runAdminJob(
  actorId: string,
  name: string,
): Promise<RunJobResult> {
  const job = ADMIN_JOBS.find((j) => j.name === name);
  if (!job) return { ok: false, error: "unknown" };
  // Importers never run full-scale against the dev DB (CLAUDE.md).
  if ("importer" in job && nodeEnv() !== "production")
    return { ok: false, error: "dev" };
  let queued: boolean;
  try {
    queued = await sendCatalogJob(name);
  } catch (err) {
    logger.error({ err, job: name }, "admin could not queue a job");
    return { ok: false, error: "unavailable" };
  }
  await insertAudit({
    actorId,
    action: "run",
    entity: "job",
    entityId: name,
    diff: { queued: [null, queued] },
  });
  logger.info({ actorId, job: name, queued }, "admin started a job");
  return { ok: true, queued };
}

// ---- Duplicates and merge ----

/**
 * Identity conflicts whose titles still exist as two or more rows, newest first. An AniList split
 * carries `keepId`: the MAL title, the suggested keeper.
 */
export async function duplicateGroups() {
  const keys = new Map<string, { ids: number[]; keepId: number | null }>();
  for (const { ids, keepId } of await repo.conflictGroups()) {
    const sorted = [...new Set(ids)].sort((a, b) => a - b);
    const key = sorted.join(",");
    keys.set(key, {
      ids: sorted,
      keepId: keepId ?? keys.get(key)?.keepId ?? null,
    });
  }
  const groups = [...keys.values()];
  const cards = await repo.mediaCards(groups.flatMap((g) => g.ids));
  const byId = new Map(cards.map((c) => [c.id, c]));
  return groups
    .map(({ ids, keepId }) => ({
      cards: ids.flatMap((id) => byId.get(id) ?? []),
      keepId,
    }))
    .filter((group) => group.cards.length >= 2);
}

/** Titles whose MAL record disagreed with them (the takeover guard), once each, while they exist. */
export async function malMismatchCards() {
  const malIdOf = new Map<number, number>();
  for (const { mediaId, malId } of await repo.malMismatches())
    if (!malIdOf.has(mediaId)) malIdOf.set(mediaId, malId);
  const cards = await repo.mediaCards([...malIdOf.keys()]);
  return cards.flatMap((card) => {
    const malId = malIdOf.get(card.id);
    return malId === undefined ? [] : [{ ...card, malId }];
  });
}

/** Merges each of `dropIds` into `keepId`, stopping at the first refusal. */
export async function mergeDuplicates(
  actorId: string,
  keepId: number,
  dropIds: number[],
): Promise<repo.MergeOutcome> {
  let total = { moved: 0, dropped: 0 };
  for (const dropId of dropIds) {
    const outcome = await repo.mergeMedia(keepId, dropId, actorId);
    if (!outcome.ok) return outcome;
    total = {
      moved: total.moved + outcome.moved,
      dropped: total.dropped + outcome.dropped,
    };
  }
  logger.info({ actorId, keepId, dropIds, ...total }, "admin merged media");
  return { ok: true, ...total };
}

// ---- Custom entries ----

export async function customEntries(before?: number) {
  const rows = await repo.customPage(before);
  const more = rows.length > config.admin.pageSize;
  const page = more ? rows.slice(0, -1) : rows;
  return { rows: page, next: more ? page.at(-1)?.id : undefined };
}

export async function promoteCustom(actorId: string, id: number) {
  const done = await repo.promoteMedia(id, actorId);
  if (done)
    logger.info({ actorId, mediaId: id }, "admin promoted custom media");
  return done;
}

// ---- Bulk import ----

export type BulkResult =
  | { ok: false; message: string }
  | {
      ok: true;
      rows: number;
      errors: BulkError[];
      titles: string[];
      created?: number;
    };

/** Validate every row, then (commit only) insert all of them or none. Returns what the preview shows. */
export async function bulkImport(
  actorId: string,
  text: string,
  commit: boolean,
): Promise<BulkResult> {
  const parsed = parseBulk(text);
  if (!parsed.ok) return parsed;
  const { inputs, errors } = validateBulk(parsed.rows);
  const known = new Set((await allGenres()).map((g) => g.id));
  const valid = inputs.flatMap((input, i) => {
    if (!input) return [];
    if (!input.genreIds.every((id) => known.has(id))) {
      errors.push({ row: i + 1, message: "genreIds: an unknown genre ID." });
      return [];
    }
    return [{ row: i + 1, input }];
  });
  const key = (kind: string, title: string) => `${kind}|${title.toLowerCase()}`;
  const existing = new Map(
    (
      await repo.existingTitles(
        valid.map(({ input }) => ({
          kind: input.kind,
          title: input.titleRomaji.toLowerCase(),
        })),
      )
    ).map((e) => [key(e.kind, e.title), e.id]),
  );
  const seen = new Set<string>();
  for (const { row, input } of valid) {
    const k = key(input.kind, input.titleRomaji);
    const id = existing.get(k);
    if (id !== undefined)
      errors.push({
        row,
        message: `already in the catalog as #${String(id)}.`,
      });
    else if (seen.has(k))
      errors.push({ row, message: "repeats an earlier row of the file." });
    seen.add(k);
  }
  errors.sort((a, b) => a.row - b.row);
  const titles = valid.slice(0, 10).map(({ input }) => input.titleRomaji);
  const result = {
    ok: true,
    rows: parsed.rows.length,
    errors,
    titles,
  } as const;
  if (!commit || errors.length > 0) return result;
  const ids = await mediaRepo.insertMediaMany(
    valid.map(({ input }) => ({ ...input, slug: slugify(input.titleRomaji) })),
    actorId,
    "bulk",
  );
  logger.info({ actorId, created: ids.length }, "admin bulk-imported media");
  return { ...result, created: ids.length };
}
