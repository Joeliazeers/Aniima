import { config } from "@/config";
import { synopsisFromPlainText } from "../sanitize";
import {
  type DateParts,
  personRole,
  providerDates,
  youtubeIdFromUrl,
} from "../shared";
import type {
  MediaFields,
  MediaKind,
  NormalizedMedia,
  ProviderAdapter,
} from "../types";
import { type MalMedia, malMediaSchema } from "./schema";

type Relation = NonNullable<NormalizedMedia["relations"]>[number]["relation"];
type GenreGroup = NonNullable<NormalizedMedia["genres"]>[number]["group"];

const SECONDS_PER_MINUTE = 60;

const FORMATS: Record<string, NonNullable<MediaFields["format"]>> = {
  tv: "tv",
  ova: "ova",
  movie: "movie",
  special: "special",
  tv_special: "special",
  ona: "ona",
  music: "music",
  manga: "manga",
  oel: "manga",
  manhwa: "manhwa",
  manhua: "manhua",
  novel: "novel",
  light_novel: "light_novel",
  one_shot: "one_shot",
  doujinshi: "doujin",
};
const STATUSES: Record<string, NonNullable<MediaFields["status"]>> = {
  finished_airing: "finished",
  finished: "finished",
  currently_airing: "releasing",
  currently_publishing: "releasing",
  not_yet_aired: "not_yet_released",
  not_yet_published: "not_yet_released",
  on_hiatus: "hiatus",
  discontinued: "cancelled",
};
const RELATIONS: Record<string, Relation> = {
  prequel: "prequel",
  sequel: "sequel",
  side_story: "side_story",
  adaptation: "adaptation",
  parent_story: "parent",
  full_story: "parent",
  alternative_setting: "alternative",
  alternative_version: "alternative",
  spin_off: "spin_off",
};
// MAL mixes genres, themes and demographics in one list. Names are the same for anime and manga; ids are not.
const GENRE_GROUPS: Record<string, GenreGroup> = Object.fromEntries([
  ...["Josei", "Kids", "Seinen", "Shoujo", "Shounen"].map(
    (name) => [name, "demographic"] as const,
  ),
  ...[
    "Action",
    "Adventure",
    "Avant Garde",
    "Award Winning",
    "Boys Love",
    "Comedy",
    "Drama",
    "Ecchi",
    "Erotica",
    "Fantasy",
    "Girls Love",
    "Gourmet",
    "Hentai",
    "Horror",
    "Mystery",
    "Romance",
    "Sci-Fi",
    "Slice of Life",
    "Sports",
    "Supernatural",
    "Suspense",
  ].map((name) => [name, "genre"] as const),
]);

/** MAL dates are "2009-04-05", "2009-04" or "2009". */
function malDate(value: string | undefined): DateParts {
  const [year, month, day] = value ? value.split("-").map(Number) : [];
  return { year, month, day };
}

/** MAL's YouTube PVs, oldest first (PV 1 before PV 2), at most `config.catalog.maxVideos`. */
export function malVideosOf(list: NonNullable<MalMedia["videos"]>) {
  return [...list]
    .sort((a, b) => a.id - b.id)
    .flatMap(({ title, url }) => {
      const youtubeId = youtubeIdFromUrl(url);
      return youtubeId ? [{ youtubeId, title: title.trim() || "PV" }] : [];
    })
    .slice(0, config.catalog.maxVideos);
}

/**
 * `[]` = MAL was asked and has none (so it isn't asked again); NULL = never asked. A season list has no
 * `videos`: not supplied, the column stays as it is.
 */
const videos = (list: MalMedia["videos"]) =>
  list ? { malVideos: malVideosOf(list) } : {};

/** MAL uses 0 for "unknown". */
const count = (n: number | undefined) => n || null;

function normalize(kind: MediaKind, raw: MalMedia): NormalizedMedia {
  const dates = providerDates(malDate(raw.start_date), malDate(raw.end_date));
  const related = (relatedKind: MediaKind, list: MalMedia["related_anime"]) =>
    (list ?? []).map(({ node, relation_type }) => ({
      target: { provider: "mal" as const, kind: relatedKind, id: node.id },
      relation: RELATIONS[relation_type] ?? "other",
    }));

  return {
    provider: "mal",
    kind,
    externalIds: [{ provider: "mal", kind, id: raw.id }],
    fields: {
      format: FORMATS[raw.media_type] ?? null,
      titleRomaji: raw.title,
      titleEnglish: raw.alternative_titles?.en || null,
      titleNative: raw.alternative_titles?.ja || null,
      synonyms: raw.alternative_titles?.synonyms ?? [],
      synopsis: synopsisFromPlainText(raw.synopsis),
      status: STATUSES[raw.status] ?? null,
      ...(kind === "anime"
        ? {
            episodes: count(raw.num_episodes),
            durationMin: raw.average_episode_duration
              ? Math.round(raw.average_episode_duration / SECONDS_PER_MINUTE)
              : null,
            season: raw.start_season?.season ?? null,
            seasonYear: raw.start_season?.year ?? null,
            ...videos(raw.videos),
          }
        : {
            chapters: count(raw.num_chapters),
            volumes: count(raw.num_volumes),
          }),
      ...dates.fields,
      coverUrl: raw.main_picture?.large ?? raw.main_picture?.medium ?? null,
      scoreMal: raw.mean ?? null,
      popularity: raw.num_list_users ?? 0,
      isNsfw: raw.nsfw === "black",
    },
    genres: (raw.genres ?? []).map(({ name }) => ({
      name,
      group: GENRE_GROUPS[name] ?? "theme",
    })),
    orgs:
      kind === "anime"
        ? (raw.studios ?? []).map(({ name }) => ({
            name,
            role: "animation_studio",
          }))
        : (raw.serialization ?? []).map(({ node }) => ({
            name: node.name,
            role: "serialization",
          })),
    ...(kind === "manga"
      ? {
          people: (raw.authors ?? []).flatMap(({ node, role }) => {
            const mapped = personRole(role);
            const name = `${node.first_name} ${node.last_name}`.trim();
            return mapped && name ? [{ name, role: mapped }] : [];
          }),
        }
      : {}),
    // Season lists carry no related_*: leaving the key out keeps the title's relations (an empty list would wipe them).
    ...(raw.related_anime || raw.related_manga
      ? {
          relations: [
            ...related("anime", raw.related_anime),
            ...related("manga", raw.related_manga),
          ],
        }
      : {}),
    ...(dates.clampedDates && { clampedDates: dates.clampedDates }),
  };
}

const adapter = (kind: MediaKind): ProviderAdapter<MalMedia> => ({
  provider: "mal",
  parse: (raw) => malMediaSchema.parse(raw),
  normalize: (raw) => normalize(kind, raw),
});

/** The payload doesn't say its kind (media_type "unknown" exists for both), so the endpoint picks the adapter. */
export const malAdapters: Record<MediaKind, ProviderAdapter<MalMedia>> = {
  anime: adapter("anime"),
  manga: adapter("manga"),
};
