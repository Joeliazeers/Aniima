import { z } from "zod";
import { config } from "@/config";
import { workerEnv } from "@/lib/env";
import {
  normalizeItems,
  type ProviderBatch,
  ProviderHttpError,
  providerClient,
} from "../fetch";
import type { MediaKind } from "../types";
import { malAdapters, malVideosOf } from "./normalize";
import { malMediaSchema } from "./schema";

// MAL API v2 with the client ID only (public data, docs/plan/03). ~1 req/s; MAL also answers 403 when throttling.

export const MAL_API = "https://api.myanimelist.net/v2";
const BASE = MAL_API;
const FORBIDDEN = 403;
const TOO_MANY_REQUESTS = 429;
const SECONDS_PER_MINUTE = 60;

// Same lists as tests/fixtures/providers/README.md. List endpoints cannot return related_*.
const LIST_FIELDS = {
  anime:
    "id,title,main_picture,alternative_titles,start_date,end_date,synopsis,mean,num_scoring_users,num_list_users,nsfw,genres,media_type,status,num_episodes,start_season,average_episode_duration,studios",
  manga:
    "id,title,main_picture,alternative_titles,start_date,end_date,synopsis,mean,num_scoring_users,num_list_users,nsfw,genres,media_type,status,num_volumes,num_chapters,authors{first_name,last_name},serialization{name}",
} satisfies Record<MediaKind, string>;
/** Detail-only fields; `videos` (PVs) exists for anime only. */
const DETAIL_EXTRA: Record<MediaKind, string> = {
  anime: ",related_anime,related_manga,videos",
  manga: ",related_anime,related_manga",
};

/** The one MAL limiter: catalog reads, user lists and token calls all wait in the same line. */
export const malSend = providerClient(() => ({
  requestsPerMinute: config.catalog.malRequestsPerSecond * SECONDS_PER_MINUTE,
  retryStatuses: [FORBIDDEN, TOO_MANY_REQUESTS],
}));

async function get(url: string): Promise<Response> {
  const response = await malSend(url, {
    headers: { "X-MAL-CLIENT-ID": workerEnv().MAL_CLIENT_ID },
  });
  if (!response.ok)
    throw new ProviderHttpError(
      response.status,
      `MAL HTTP ${String(response.status)}: ${(await response.text()).slice(0, 300)}`,
    );
  return response;
}

/** One title by MAL ID. A title MAL no longer has throws a 404: a bad ID for the importer (03). */
export async function fetchMalMedia(
  kind: MediaKind,
  id: number,
): Promise<ProviderBatch> {
  const fields = LIST_FIELDS[kind] + DETAIL_EXTRA[kind];
  const response = await get(
    `${BASE}/${kind}/${String(id)}?fields=${encodeURIComponent(fields)}`,
  );
  return normalizeItems(malAdapters[kind], [await response.json()]);
}

const videosOnly = z.object({ videos: malMediaSchema.shape.videos });

/** Just a title's PVs (`fields=videos`, anime). A title MAL no longer has throws a 404. */
export async function fetchMalVideos(id: number) {
  const response = await get(`${BASE}/anime/${String(id)}?fields=videos`);
  return malVideosOf(videosOnly.parse(await response.json()).videos ?? []);
}

const seasonPage = z.object({
  data: z.array(z.object({ node: z.unknown() })),
  paging: z.object({ next: z.string().optional() }).optional(),
});

/** Every anime of one season (all pages, NSFW included). */
export async function fetchMalSeason(
  year: number,
  season: "winter" | "spring" | "summer" | "fall",
): Promise<ProviderBatch> {
  const all: ProviderBatch = { records: [], failed: 0 };
  let url: string | undefined =
    `${BASE}/anime/season/${String(year)}/${season}?nsfw=true` +
    `&limit=${String(config.catalog.malSeasonPageSize)}&fields=${encodeURIComponent(LIST_FIELDS.anime)}`;
  while (url) {
    const page = seasonPage.parse(await (await get(url)).json());
    const batch = normalizeItems(
      malAdapters.anime,
      page.data.map((d) => d.node),
    );
    all.records.push(...batch.records);
    all.failed += batch.failed;
    const next = page.paging?.next;
    // Only ever follow MAL's own API: the next link comes from a response body.
    url = next?.startsWith(`${BASE}/`) ? next : undefined;
  }
  return all;
}
