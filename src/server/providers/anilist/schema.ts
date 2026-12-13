import { z } from "zod";

// One `Page.media` item from tests/fixtures/providers/anilist/query.graphql.

const int = z.number().int();
const fuzzyDate = z.object({
  year: int.nullable(),
  month: int.nullable(),
  day: int.nullable(),
});
const mediaType = z.enum(["ANIME", "MANGA"]);
const edges = <T extends z.ZodType>(edge: T) =>
  z.object({ edges: z.array(edge) }).nullable();

export const anilistMediaSchema = z.object({
  id: int,
  idMal: int.nullable(),
  type: mediaType,
  format: z
    .enum([
      "TV",
      "TV_SHORT",
      "MOVIE",
      "SPECIAL",
      "OVA",
      "ONA",
      "MUSIC",
      "MANGA",
      "NOVEL",
      "ONE_SHOT",
    ])
    .nullable(),
  status: z
    .enum(["FINISHED", "RELEASING", "NOT_YET_RELEASED", "CANCELLED", "HIATUS"])
    .nullable(),
  countryOfOrigin: z.string().nullable(),
  isAdult: z.boolean().nullable(),
  title: z.object({
    romaji: z.string(),
    english: z.string().nullable(),
    native: z.string().nullable(),
  }),
  synonyms: z.array(z.string()).nullable(),
  description: z.string().nullable(),
  episodes: int.nullable(),
  chapters: int.nullable(),
  volumes: int.nullable(),
  duration: int.nullable(),
  season: z.enum(["WINTER", "SPRING", "SUMMER", "FALL"]).nullable(),
  seasonYear: int.nullable(),
  startDate: fuzzyDate,
  endDate: fuzzyDate,
  coverImage: z
    .object({ extraLarge: z.string().nullable(), color: z.string().nullable() })
    .nullable(),
  bannerImage: z.string().nullable(),
  trailer: z
    .object({ id: z.string().nullable(), site: z.string().nullable() })
    .nullish(),
  externalLinks: z
    .array(
      z.object({
        url: z.string().nullable(),
        site: z.string(),
        type: z.string().nullable(),
        icon: z.string().nullable(),
        color: z.string().nullable(),
        isDisabled: z.boolean().nullable(),
      }),
    )
    .nullish(),
  genres: z.array(z.string()).nullable(),
  averageScore: int.nullable(),
  popularity: int.nullable(),
  tags: z
    .array(z.object({ name: z.string(), rank: int.nullable() }))
    .nullable(),
  studios: edges(
    z.object({
      node: z.object({
        id: int,
        name: z.string(),
        isAnimationStudio: z.boolean(),
      }),
    }),
  ),
  staff: edges(
    z.object({
      role: z.string().nullable(),
      node: z.object({
        id: int,
        name: z.object({ full: z.string().nullable() }),
      }),
    }),
  ),
  // A string, not an enum: a new AniList relation type maps to "other" instead of rejecting the title.
  relations: edges(
    z.object({
      relationType: z.string().nullable(),
      node: z.object({ id: int, type: mediaType }),
    }),
  ),
});

export type AnilistMedia = z.infer<typeof anilistMediaSchema>;
