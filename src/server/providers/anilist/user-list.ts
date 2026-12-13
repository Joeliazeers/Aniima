import { z } from "zod";
import { config } from "@/config";
import type { MediaKind } from "../types";
import { anilistQuery } from "./client";

// A user's public AniList list by username (docs/plan/03, "Import"). Statuses stay AniList's own words;
// server/mal/status-map.ts maps them. Scores come as 0-10 whole numbers (`format: POINT_10`) whatever the
// user's own score format, so nothing is rounded here.

const ANILIST_STATUSES = [
  "CURRENT",
  "PLANNING",
  "COMPLETED",
  "DROPPED",
  "PAUSED",
  "REPEATING",
] as const;
export type AnilistStatus = (typeof ANILIST_STATUSES)[number];

export interface AnilistListEntry {
  kind: MediaKind;
  anilistId: number;
  title: string | null;
  status: AnilistStatus;
  /** null = not scored (AniList sends 0). */
  score: number | null;
  progress: number;
  progressVolumes: number;
  isRepeating: boolean;
  repeatCount: number;
  /** `YYYY-MM-DD`; a partial AniList date or none is null. */
  startedAt: string | null;
  finishedAt: string | null;
  notes: string | null;
  /** ISO time of AniList's last change. */
  updatedAt: string | null;
}

const MEDIA_TYPE: Record<MediaKind, string> = {
  anime: "ANIME",
  manga: "MANGA",
};

const QUERY = `query ($userName: String, $type: MediaType, $chunk: Int, $perChunk: Int) {
  MediaListCollection(userName: $userName, type: $type, chunk: $chunk, perChunk: $perChunk) {
    hasNextChunk
    lists {
      entries {
        status
        score(format: POINT_10)
        progress
        progressVolumes
        repeat
        notes
        updatedAt
        startedAt { year month day }
        completedAt { year month day }
        media { id title { romaji } }
      }
    }
  }
}`;

const count = z.number().int().nonnegative().catch(0);
const date = z
  .object({
    year: z.number().int().nullable(),
    month: z.number().int().nullable(),
    day: z.number().int().nullable(),
  })
  .nullable();
const collection = z.object({
  data: z.object({
    MediaListCollection: z.object({
      hasNextChunk: z.boolean(),
      lists: z.array(
        z.object({
          entries: z.array(
            z.object({
              status: z.enum(ANILIST_STATUSES),
              score: z.number().catch(0),
              progress: count,
              progressVolumes: count.nullable(),
              repeat: count,
              notes: z.string().nullable(),
              updatedAt: z.number().int().nullable(),
              startedAt: date,
              completedAt: date,
              media: z.object({
                id: z.number().int().positive(),
                title: z.object({ romaji: z.string().nullable() }),
              }),
            }),
          ),
        }),
      ),
    }),
  }),
});
type Entry = z.infer<
  typeof collection
>["data"]["MediaListCollection"]["lists"][number]["entries"][number];

const pad = (n: number) => String(n).padStart(2, "0");
const day = (d: Entry["startedAt"]) =>
  d?.year && d.month && d.day
    ? `${String(d.year)}-${pad(d.month)}-${pad(d.day)}`
    : null;

function fromApi(kind: MediaKind, e: Entry): AnilistListEntry {
  return {
    kind,
    anilistId: e.media.id,
    title: e.media.title.romaji,
    status: e.status,
    score:
      e.score >= config.list.scoreMin
        ? Math.min(Math.round(e.score), config.list.scoreMax)
        : null,
    progress: e.progress,
    progressVolumes: e.progressVolumes ?? 0,
    isRepeating: e.status === "REPEATING",
    repeatCount: e.repeat,
    startedAt: day(e.startedAt),
    finishedAt: day(e.completedAt),
    notes: e.notes?.trim().slice(0, config.list.notesMaxLength) || null,
    updatedAt: e.updatedAt ? new Date(e.updatedAt * 1000).toISOString() : null,
  };
}

/**
 * Every entry of one kind. AniList sends the status lists plus the user's custom lists, so a title can come
 * twice with the same data: the first wins. A missing user is a 404 and a private list a 403, as MAL's.
 */
export async function fetchAnilistUserList(
  kind: MediaKind,
  username: string,
): Promise<AnilistListEntry[]> {
  const byId = new Map<number, AnilistListEntry>();
  for (let chunk = 1, more = true; more; chunk += 1) {
    const { MediaListCollection } = collection.parse(
      await anilistQuery({
        query: QUERY,
        variables: {
          userName: username,
          type: MEDIA_TYPE[kind],
          chunk,
          perChunk: config.anilist.listChunkSize,
        },
      }),
    ).data;
    for (const list of MediaListCollection.lists)
      for (const e of list.entries)
        if (!byId.has(e.media.id)) byId.set(e.media.id, fromApi(kind, e));
    more = MediaListCollection.hasNextChunk;
  }
  return [...byId.values()];
}
