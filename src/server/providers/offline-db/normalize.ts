import { providerDate } from "../shared";
import type {
  ExternalId,
  MediaFields,
  NormalizedMedia,
  ProviderAdapter,
} from "../types";
import { type OfflineDbAnime, offlineDbAnimeSchema } from "./schema";

const SECONDS_PER_MINUTE = 60;

const FORMATS = {
  TV: "tv",
  MOVIE: "movie",
  OVA: "ova",
  ONA: "ona",
  SPECIAL: "special",
  UNKNOWN: null,
} as const satisfies Record<OfflineDbAnime["type"], MediaFields["format"]>;
const STATUSES = {
  FINISHED: "finished",
  ONGOING: "releasing",
  UPCOMING: "not_yet_released",
  UNKNOWN: null,
} as const satisfies Record<OfflineDbAnime["status"], MediaFields["status"]>;
const SEASONS = {
  WINTER: "winter",
  SPRING: "spring",
  SUMMER: "summer",
  FALL: "fall",
  UNDEFINED: null,
} as const satisfies Record<
  OfflineDbAnime["animeSeason"]["season"],
  MediaFields["season"]
>;

// An entry has no ID of its own; it is a list of other sites' URLs. Only these four become cross-IDs (02).
const SOURCE =
  /^https:\/\/(myanimelist\.net|anilist\.co|anidb\.net|kitsu\.(?:app|io))\/anime\/(\d+)$/;
const SOURCE_PROVIDERS: Record<string, ExternalId["provider"]> = {
  "myanimelist.net": "mal",
  "anilist.co": "anilist",
  "anidb.net": "anidb",
  "kitsu.app": "kitsu",
  "kitsu.io": "kitsu",
};

function externalIds(sources: string[]): ExternalId[] {
  return sources.flatMap((url) => {
    const [, host, id] = SOURCE.exec(url) ?? [];
    const provider = host && SOURCE_PROVIDERS[host];
    return provider && id
      ? [{ provider, kind: "anime" as const, id: Number(id) }]
      : [];
  });
}

function normalize(raw: OfflineDbAnime): NormalizedMedia {
  const { year } = providerDate({ year: raw.animeSeason.year });
  return {
    provider: "offline_db",
    kind: "anime",
    externalIds: externalIds(raw.sources),
    fields: {
      format: FORMATS[raw.type],
      titleRomaji: raw.title,
      synonyms: raw.synonyms,
      status: STATUSES[raw.status],
      episodes: raw.episodes || null,
      durationMin: raw.duration
        ? Math.round(raw.duration.value / SECONDS_PER_MINUTE)
        : null,
      season: SEASONS[raw.animeSeason.season],
      seasonYear: year,
      startYear: year,
      coverUrl: raw.picture,
    },
  };
}

export const offlineDbAdapter: ProviderAdapter<OfflineDbAnime> = {
  provider: "offline_db",
  parse: (raw) => offlineDbAnimeSchema.parse(raw),
  normalize,
};
