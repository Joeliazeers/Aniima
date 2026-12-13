import type { mediaFormat, releaseStatus, season } from "@/server/db/schema";

// Client-safe half of the browse URL contract (no zod, no Buffer): the filter shape, its option lists
// and the canonical query string. Parsing and cursors live in browse-params.ts (server only).

export type Format = (typeof mediaFormat.enumValues)[number];
export type Status = (typeof releaseStatus.enumValues)[number];
export type Season = (typeof season.enumValues)[number];

export const SORTS = ["popularity", "score", "newest"] as const;
export type Sort = (typeof SORTS)[number];
export type Kind = "anime" | "manga";

export interface BrowseFilter {
  kind: Kind;
  q: string;
  format: Format[];
  /** Genre slugs; the service maps them to ids. */
  genre: string[];
  status: Status[];
  year?: number;
  season?: Season;
  score?: number;
  sort: Sort;
}

const ANIME_FORMATS: Format[] = [
  "tv",
  "tv_short",
  "movie",
  "ova",
  "ona",
  "special",
  "music",
];
export const FORMATS: Record<Kind, readonly Format[]> = {
  anime: ANIME_FORMATS,
  manga: [
    "manga",
    "manhwa",
    "manhua",
    "novel",
    "light_novel",
    "one_shot",
    "doujin",
  ],
};
// Runtime lists: the db enums can't be imported as values outside repos, so these mirror them (types are derived).
export const STATUSES: readonly Status[] = [
  "not_yet_released",
  "releasing",
  "finished",
  "hiatus",
  "cancelled",
];
export const SEASONS: readonly Season[] = [
  "winter",
  "spring",
  "summer",
  "fall",
];
export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Canonical query string: fixed key order, defaults omitted. Also the Suspense key. */
export function browseQueryString(
  filter: BrowseFilter,
  after?: string,
): string {
  const p = new URLSearchParams();
  if (filter.kind !== "anime") p.set("kind", filter.kind);
  if (filter.q) p.set("q", filter.q);
  if (filter.format.length) p.set("format", filter.format.join(","));
  if (filter.genre.length) p.set("genre", filter.genre.join(","));
  if (filter.status.length) p.set("status", filter.status.join(","));
  if (filter.year) p.set("year", String(filter.year));
  if (filter.season) p.set("season", filter.season);
  if (filter.score) p.set("score", String(filter.score));
  if (filter.sort !== "popularity") p.set("sort", filter.sort);
  if (after) p.set("after", after);
  return p.toString();
}
