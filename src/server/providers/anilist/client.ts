import { z } from "zod";
import { config } from "@/config";
import { workerEnv } from "@/lib/env";
import {
  normalizeItems,
  type ProviderBatch,
  ProviderHttpError,
  providerClient,
} from "../fetch";
import { anilistAdapter } from "./normalize";

// AniList GraphQL (docs/plan/03). Paging stops at 5,000 entries and there is no id_greater,
// so bulk reads go by `id_in` batches; `status` + `page` only for small sets (upcoming), newest first
// so a list ever longer than the cap loses its oldest entries, not the new announcements.

const ENDPOINT = "https://graphql.anilist.co";
/** AniList answers 400 for any page reaching past this many entries (checked 2026-10-13). */
export const ANILIST_MAX_ENTRIES = 5000;
const TOO_MANY_REQUESTS = 429;

/** One media's selection set: the same as tests/fixtures/providers/anilist/query.graphql (unit-tested). */
export const ANILIST_MEDIA_FIELDS = `
  id
  idMal
  type
  format
  status
  countryOfOrigin
  isAdult
  title {
    romaji
    english
    native
  }
  synonyms
  description
  episodes
  chapters
  volumes
  duration
  season
  seasonYear
  startDate {
    year
    month
    day
  }
  endDate {
    year
    month
    day
  }
  coverImage {
    extraLarge
    color
  }
  bannerImage
  trailer {
    id
    site
  }
  externalLinks {
    url
    site
    type
    icon
    color
    isDisabled
  }
  genres
  averageScore
  popularity
  tags {
    name
    rank
  }
  studios {
    edges {
      isMain
      node {
        id
        name
        isAnimationStudio
      }
    }
  }
  staff(perPage: 25) {
    edges {
      role
      node {
        id
        name {
          full
        }
      }
    }
  }
  relations {
    edges {
      relationType(version: 2)
      node {
        id
        type
      }
    }
  }
`;

const PAGE_QUERY = `query ($ids: [Int], $status: MediaStatus, $page: Int, $perPage: Int) {
  Page(page: $page, perPage: $perPage) {
    pageInfo { hasNextPage }
    media(id_in: $ids, status: $status, sort: ID_DESC) {${ANILIST_MEDIA_FIELDS}}
  }
}`;
const MAX_ID_QUERY = "{ Page(perPage: 1) { media(sort: ID_DESC) { id } } }";

const send = providerClient(() => ({
  requestsPerMinute: workerEnv().ANILIST_RPM,
  retryStatuses: [TOO_MANY_REQUESTS],
}));

const page = <T extends z.ZodType>(content: T) =>
  z.object({ data: z.object({ Page: content }) });
const mediaPage = page(
  z.object({
    pageInfo: z.object({ hasNextPage: z.boolean() }),
    media: z.array(z.unknown()),
  }),
);
const maxIdPage = page(
  z.object({ media: z.array(z.object({ id: z.number().int() })).min(1) }),
);

export async function anilistQuery(body: object): Promise<unknown> {
  const response = await send(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok)
    throw new ProviderHttpError(
      response.status,
      `AniList HTTP ${String(response.status)}: ${(await response.text()).slice(0, 300)}`,
    );
  return response.json();
}

/** One page (≤ config.catalog.anilistPageSize) by ID list, or by status and page number. */
export async function fetchAnilistPage(variables: {
  ids?: number[];
  status?: "NOT_YET_RELEASED";
  page?: number;
}): Promise<ProviderBatch & { hasNextPage: boolean }> {
  const { Page } = mediaPage.parse(
    await anilistQuery({
      query: PAGE_QUERY,
      variables: { perPage: config.catalog.anilistPageSize, ...variables },
    }),
  ).data;
  return {
    ...normalizeItems(anilistAdapter, Page.media),
    hasNextPage: Page.pageInfo.hasNextPage,
  };
}

/** The highest AniList media ID right now: where the seed sweep ends. */
export async function fetchAnilistMaxId(): Promise<number> {
  const { media } = maxIdPage.parse(await anilistQuery({ query: MAX_ID_QUERY }))
    .data.Page;
  return media[0]?.id ?? 0;
}
