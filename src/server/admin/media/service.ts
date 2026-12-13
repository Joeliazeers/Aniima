import { config } from "@/config";
import { logger } from "@/lib/logger";
import { allGenres } from "@/server/catalog/browse-service";
import { slugify } from "@/server/catalog/service";
import type { MediaInput } from "./input";
import * as repo from "./repo";

// Admin → Media rules (04 §4.2, DESIGN.md "Admin"). Callers already passed requireAdmin().

/** Provider rank (03, "Field ownership"): the best-ranked provider with its own record owns the title. */
const OWNER_RANK = ["anilist", "mal", "offline_db"] as const;

export async function mediaTable(query: repo.MediaTableQuery) {
  const rows = await repo.mediaPage(query);
  const more = rows.length > config.admin.pageSize;
  const page = more ? rows.slice(0, -1) : rows;
  return { rows: page, next: more ? page.at(-1)?.id : undefined };
}

/** The edit page: the row, who owns it (null = added by hand), its IDs and list count, the genre chips. */
export async function mediaForEdit(id: number) {
  const [found, genres] = await Promise.all([
    repo.findMediaForEdit(id),
    allGenres(),
  ]);
  if (!found) return null;
  const owner =
    OWNER_RANK.find((p) =>
      found.externalIds.some((e) => e.provider === p && e.hashed),
    ) ?? null;
  return { ...found, owner, genres };
}

export const genresForForm = allGenres;

export type SaveMediaResult =
  | { ok: true; id: number }
  | { ok: false; error: "not_found" | "unknown_genre" | "kind_changed" };

async function knownGenres(ids: number[]) {
  const known = new Set((await allGenres()).map((g) => g.id));
  return ids.every((id) => known.has(id));
}

/** A hand-made public title: no external ID, so no provider refreshes it. */
export async function createMedia(
  actorId: string,
  input: MediaInput,
): Promise<SaveMediaResult> {
  if (!(await knownGenres(input.genreIds)))
    return { ok: false, error: "unknown_genre" };
  const id = await repo.insertMedia(
    { ...input, slug: slugify(input.titleRomaji) },
    actorId,
  );
  logger.info({ actorId, mediaId: id }, "admin created media");
  return { ok: true, id };
}

/** Kind is fixed after create: the repo refuses a form whose kind differs from the row's. */
export async function updateMedia(
  actorId: string,
  id: number,
  input: MediaInput,
): Promise<SaveMediaResult> {
  if (!(await knownGenres(input.genreIds)))
    return { ok: false, error: "unknown_genre" };
  const diff = await repo.updateMedia(
    id,
    { ...input, slug: slugify(input.titleRomaji) },
    actorId,
  );
  if (!diff) return { ok: false, error: "not_found" };
  if (diff === "kind_changed") return { ok: false, error: "kind_changed" };
  logger.info(
    { actorId, mediaId: id, fields: Object.keys(diff) },
    "admin edited media",
  );
  return { ok: true, id };
}

export async function deleteMedia(actorId: string, id: number) {
  const outcome = await repo.deleteMedia(id, actorId);
  if (outcome?.deleted)
    logger.info({ actorId, mediaId: id }, "admin deleted media");
  return outcome;
}
