import { cacheLife, cacheTag } from "next/cache";
import type { Kind } from "./browse-query";
import {
  findMediaDetail,
  findSimilar,
  type MediaCard,
  type MediaDetail,
} from "./repo";

export type { MediaDetail };

/**
 * Detail page data, cached per title (docs/plan/06, 07). The worker can't reach Next's cache, so an
 * imported change shows within `hours`; admin edits call `revalidateTag("media:<id>")` (docs/plan/03).
 * Null for an unknown id, the wrong kind, a private entry, or nsfw when the viewer hasn't opted in.
 */
export async function getMediaDetail(
  id: number,
  kind: Kind,
  options: { includeNsfw: boolean },
): Promise<MediaDetail | null> {
  "use cache";
  cacheTag(`media:${String(id)}`, "catalog");
  cacheLife("hours");
  return findMediaDetail(id, kind, options);
}

/** "Similar" row of a detail page: same cache rules as the page (the tags change only on import). */
export async function getSimilar(
  id: number,
  kind: Kind,
  options: { includeNsfw: boolean },
): Promise<MediaCard[]> {
  "use cache";
  cacheTag(`media:${String(id)}`, "catalog");
  cacheLife("hours");
  return findSimilar(id, kind, options);
}
