import { cacheLife, cacheTag } from "next/cache";
import { config } from "@/config";
import { decodeCursor, encodeCursor } from "./browse-params";
import type { BrowseFilter } from "./browse-query";
import {
  browseMedia,
  listGenres,
  searchTop,
  type BrowseQuery,
  type MediaCard,
} from "./repo";
import { currentAndNextSeason } from "./season";
import { slugify } from "./service";

// Cached catalog reads for /browse and the search palette (docs/plan/07, "Rendering & caching").
// Arguments are canonical (sorted lists, defaults dropped) so one result set is one cache entry.
// Catalog data changes through the worker, which can't reach Next's cache: entries expire by cacheLife.
// Only admin edits call revalidateTag("catalog").

export interface GenreChip {
  id: number;
  slug: string;
  name: string;
  group: GenreGroup;
  /** Hentai and Erotica: hidden unless the viewer opted into NSFW (docs/plan/04). */
  nsfw: boolean;
}
export type GenreGroup = "genre" | "theme" | "demographic";
export interface BrowseResult {
  items: MediaCard[];
  nextCursor: string | null;
  fuzzy: boolean;
}

const NSFW_GENRES = new Set(["Hentai", "Erotica"]);

/** The `genre` group only: themes and demographics are not browse chips (decision, Phase 1C). */
export async function genreChips(options: {
  includeNsfw: boolean;
}): Promise<GenreChip[]> {
  return (await allGenres()).filter(
    (g) => g.group === "genre" && (options.includeNsfw || !g.nsfw),
  );
}

/** Every genre, theme and demographic, by name (recommendation preferences show all three groups). */
export async function allGenres(): Promise<GenreChip[]> {
  "use cache";
  cacheTag("catalog");
  cacheLife("days");
  return (await listGenres()).map((g) => ({
    id: g.id,
    slug: slugify(g.name) ?? String(g.id),
    name: g.name,
    group: g.group,
    nsfw: NSFW_GENRES.has(g.name),
  }));
}

export async function browse(
  filter: BrowseFilter,
  after: string | undefined,
  options: { includeNsfw: boolean },
): Promise<BrowseResult> {
  const chips = await genreChips(options);
  const { genre, ...rest } = filter;
  const genreIds = genre
    .map((slug) => chips.find((g) => g.slug === slug)?.id)
    .filter((id): id is number => id !== undefined)
    .sort((a, b) => a - b);
  return browseCached({
    ...rest,
    genreIds,
    after,
    includeNsfw: options.includeNsfw,
  });
}

type CanonicalQuery = Omit<BrowseFilter, "genre"> & {
  genreIds: number[];
  after: string | undefined;
  includeNsfw: boolean;
};

async function browseCached(canonical: CanonicalQuery): Promise<BrowseResult> {
  "use cache";
  cacheTag("catalog");
  cacheLife("hours");
  const { after, format, status, ...rest } = canonical;
  const query: BrowseQuery = {
    ...rest,
    formats: format,
    statuses: status,
    after: after
      ? (decodeCursor(canonical.sort, after) ?? undefined)
      : undefined,
    limit: config.pagination.pageSize,
  };
  const page = await browseMedia(query);
  return {
    items: page.items,
    nextCursor: page.next
      ? encodeCursor(query.sort, page.next.value, page.next.id)
      : null,
    fuzzy: page.fuzzy,
  };
}

/** Palette search: `config.search.maxResults` per kind, anime first. Same tiers as /browse. */
export async function searchCatalog(
  q: string,
  options: { includeNsfw: boolean },
): Promise<MediaCard[]> {
  "use cache";
  cacheTag("catalog");
  cacheLife("hours");
  const text = q
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, config.search.maxQueryLength);
  if (!text) return [];
  return searchTop(text, {
    includeNsfw: options.includeNsfw,
    perKind: config.search.maxResults,
  });
}

export interface SeasonTrending {
  year: number;
  season: NonNullable<BrowseQuery["season"]>;
  items: MediaCard[];
}

/** Landing strip and hero collage (04 §4.5): this season's most popular anime, no NSFW. */
export async function trendingThisSeason(): Promise<SeasonTrending> {
  "use cache";
  cacheTag("catalog");
  cacheLife("hours");
  // Inside the cached scope, so the date is fixed per cache entry and the page can still prerender.
  const [current] = currentAndNextSeason(new Date());
  if (!current) throw new Error("currentAndNextSeason returned no season");
  const page = await browseMedia({
    kind: "anime",
    q: "",
    formats: [],
    genreIds: [],
    statuses: [],
    year: current.year,
    season: current.season,
    sort: "popularity",
    includeNsfw: false,
    limit: config.landing.trendingCount,
  });
  return { ...current, items: page.items };
}
