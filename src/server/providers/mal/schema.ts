import { z } from "zod";

// GET /v2/{anime|manga}/{id}?fields=… (fields: tests/fixtures/providers/README.md).

const int = z.number().int();
const named = z.object({ id: int, name: z.string() });
const related = z
  .array(z.object({ node: z.object({ id: int }), relation_type: z.string() }))
  .optional();

export const malMediaSchema = z.object({
  /** Anime detail only (`fields=videos`): PVs, newest first. */
  videos: z
    .array(z.object({ id: int, title: z.string(), url: z.string() }))
    .optional(),
  id: int,
  title: z.string(),
  main_picture: z
    .object({ medium: z.string(), large: z.string().optional() })
    .optional(),
  alternative_titles: z
    .object({
      synonyms: z.array(z.string()).optional(),
      en: z.string().optional(),
      ja: z.string().optional(),
    })
    .optional(),
  start_date: z.string().optional(),
  end_date: z.string().optional(),
  synopsis: z.string().optional(),
  mean: z.number().optional(),
  num_list_users: int.optional(),
  nsfw: z.enum(["white", "gray", "black"]).optional(),
  genres: z.array(named).optional(),
  // Strings, not enums: an unknown value normalizes to null instead of rejecting the title.
  media_type: z.string(),
  status: z.string(),
  num_episodes: int.optional(),
  start_season: z
    .object({
      year: int,
      season: z.enum(["winter", "spring", "summer", "fall"]),
    })
    .optional(),
  average_episode_duration: int.optional(),
  studios: z.array(named).optional(),
  num_volumes: int.optional(),
  num_chapters: int.optional(),
  authors: z
    .array(
      z.object({
        node: z.object({
          id: int,
          first_name: z.string(),
          last_name: z.string(),
        }),
        role: z.string(),
      }),
    )
    .optional(),
  serialization: z.array(z.object({ node: named })).optional(),
  related_anime: related,
  related_manga: related,
});

export type MalMedia = z.infer<typeof malMediaSchema>;
