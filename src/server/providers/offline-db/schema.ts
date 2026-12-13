import { z } from "zod";

// One anime line of the anime-offline-database.jsonl release (line 1 is the licence header, not a record).
// Unused keys (score, tags, relatedAnime, studios, producers) are stripped: see 03, field ownership.

const int = z.number().int();

export const offlineDbAnimeSchema = z.object({
  sources: z.array(z.string()).min(1),
  title: z.string(),
  type: z.enum(["TV", "MOVIE", "OVA", "ONA", "SPECIAL", "UNKNOWN"]),
  episodes: int,
  status: z.enum(["FINISHED", "ONGOING", "UPCOMING", "UNKNOWN"]),
  animeSeason: z.object({
    season: z.enum(["WINTER", "SPRING", "SUMMER", "FALL", "UNDEFINED"]),
    year: int.optional(),
  }),
  picture: z.string(),
  duration: z.object({ value: int, unit: z.literal("SECONDS") }).optional(),
  synonyms: z.array(z.string()),
});

export type OfflineDbAnime = z.infer<typeof offlineDbAnimeSchema>;
