import { config } from "@/config";
import { sanitizeSynopsis } from "../sanitize";
import { personRole, providerDates, youtubeIdOrNull } from "../shared";
import type {
  MediaFields,
  MediaKind,
  NormalizedMedia,
  ProviderAdapter,
} from "../types";
import { type AnilistMedia, anilistMediaSchema } from "./schema";

type Format = NonNullable<MediaFields["format"]>;
type Relation = NonNullable<NormalizedMedia["relations"]>[number]["relation"];

const FORMATS: Record<NonNullable<AnilistMedia["format"]>, Format> = {
  TV: "tv",
  TV_SHORT: "tv_short",
  MOVIE: "movie",
  SPECIAL: "special",
  OVA: "ova",
  ONA: "ona",
  MUSIC: "music",
  MANGA: "manga",
  NOVEL: "novel",
  ONE_SHOT: "one_shot",
};
const MANGA_BY_COUNTRY: Record<string, Format> = {
  KR: "manhwa",
  CN: "manhua",
  TW: "manhua",
};
const STATUSES = {
  FINISHED: "finished",
  RELEASING: "releasing",
  NOT_YET_RELEASED: "not_yet_released",
  CANCELLED: "cancelled",
  HIATUS: "hiatus",
} as const;
const SEASONS = {
  WINTER: "winter",
  SPRING: "spring",
  SUMMER: "summer",
  FALL: "fall",
} as const;
const RELATIONS: Record<string, Relation> = {
  PREQUEL: "prequel",
  SEQUEL: "sequel",
  SIDE_STORY: "side_story",
  ADAPTATION: "adaptation",
  SOURCE: "adaptation",
  PARENT: "parent",
  ALTERNATIVE: "alternative",
  SPIN_OFF: "spin_off",
};

const kindOf = (type: AnilistMedia["type"]): MediaKind =>
  type === "ANIME" ? "anime" : "manga";

function format(raw: AnilistMedia): Format | null {
  if (raw.format === "MANGA")
    return MANGA_BY_COUNTRY[raw.countryOfOrigin ?? ""] ?? "manga";
  return raw.format && FORMATS[raw.format];
}

const youtubeId = (trailer: AnilistMedia["trailer"]) =>
  trailer?.site === "youtube" ? youtubeIdOrNull(trailer.id) : null;

const ICON_ORIGIN = "https://s4.anilist.co/";
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/** http(s) only: the URL becomes an href. */
function webUrl(raw: string | null): string | null {
  try {
    const url = new URL(raw ?? "");
    return url.protocol === "https:" || url.protocol === "http:"
      ? url.href
      : null;
  } catch {
    return null;
  }
}

/**
 * Official streaming pages (AniList's moderators keep externalLinks to licensed sources). One per site:
 * a title can list a site twice for two languages. None = null.
 */
function streamingLinks(links: AnilistMedia["externalLinks"]) {
  const seen = new Set<string>();
  const found = (links ?? []).flatMap((link) => {
    const url = webUrl(link.url);
    if (link.type !== "STREAMING" || link.isDisabled || !url) return [];
    if (seen.has(link.site)) return [];
    seen.add(link.site);
    return [
      {
        site: link.site,
        url,
        icon: link.icon?.startsWith(ICON_ORIGIN) ? link.icon : null,
        color: link.color && HEX_COLOR.test(link.color) ? link.color : null,
      },
    ];
  });
  return found.length ? found : null;
}

function normalize(raw: AnilistMedia): NormalizedMedia {
  const kind = kindOf(raw.type);
  const dates = providerDates(raw.startDate, raw.endDate);
  const people = (raw.staff?.edges ?? []).flatMap(({ role, node }) => {
    const mapped = role ? personRole(role) : undefined;
    return mapped && node.name.full
      ? [{ name: node.name.full, role: mapped, anilistId: node.id }]
      : [];
  });

  return {
    provider: "anilist",
    kind,
    externalIds: [
      { provider: "anilist", kind, id: raw.id },
      ...(raw.idMal ? [{ provider: "mal" as const, kind, id: raw.idMal }] : []),
    ],
    fields: {
      format: format(raw),
      titleRomaji: raw.title.romaji,
      titleEnglish: raw.title.english,
      titleNative: raw.title.native,
      synonyms: raw.synonyms ?? [],
      synopsis: sanitizeSynopsis(raw.description),
      status: raw.status && STATUSES[raw.status],
      ...(kind === "anime"
        ? {
            episodes: raw.episodes,
            durationMin: raw.duration,
            season: raw.season && SEASONS[raw.season],
            seasonYear: raw.seasonYear,
          }
        : { chapters: raw.chapters, volumes: raw.volumes }),
      ...dates.fields,
      coverUrl: raw.coverImage?.extraLarge ?? null,
      coverColor: raw.coverImage?.color ?? null,
      bannerUrl: raw.bannerImage,
      ...(kind === "anime" && {
        trailerYoutubeId: youtubeId(raw.trailer),
        streamingLinks: streamingLinks(raw.externalLinks),
      }),
      scoreAnilist: raw.averageScore,
      popularity: raw.popularity ?? 0,
      isNsfw: raw.isAdult ?? false,
    },
    genres: (raw.genres ?? []).map((name) => ({ name, group: "genre" })),
    tags: (raw.tags ?? []).flatMap(({ name, rank }) =>
      rank !== null && rank >= config.catalog.tagMinRank
        ? [{ name, rank }]
        : [],
    ),
    orgs: (raw.studios?.edges ?? []).map(({ node }) => ({
      name: node.name,
      role: node.isAnimationStudio ? "animation_studio" : "producer",
      anilistId: node.id,
    })),
    // 02: manga authors only in v1.
    ...(kind === "manga" ? { people } : {}),
    relations: (raw.relations?.edges ?? []).map(({ relationType, node }) => ({
      target: { provider: "anilist", kind: kindOf(node.type), id: node.id },
      relation: RELATIONS[relationType ?? ""] ?? "other",
    })),
    ...(dates.clampedDates && { clampedDates: dates.clampedDates }),
  };
}

export const anilistAdapter: ProviderAdapter<AnilistMedia> = {
  provider: "anilist",
  parse: (raw) => anilistMediaSchema.parse(raw),
  normalize,
};
