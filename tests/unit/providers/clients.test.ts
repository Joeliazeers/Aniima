import { readFileSync } from "node:fs";
import { zstdCompressSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ANILIST_MEDIA_FIELDS,
  fetchAnilistMaxId,
  fetchAnilistPage,
} from "@/server/providers/anilist/client";
import { ProviderHttpError } from "@/server/providers/fetch";
import { fetchMalMedia, fetchMalSeason } from "@/server/providers/mal/client";
import { offlineDbBatches } from "@/server/providers/offline-db/client";
import { readFixture } from "../../fixtures/providers/read";

// No waiting on the real pace in unit tests; the limiter itself is tested in rate-limiter.test.ts.
vi.mock("@/config", async (importOriginal) => {
  const { config } = await importOriginal<typeof import("@/config")>();
  return {
    config: {
      ...config,
      catalog: { ...config.catalog, malRequestsPerSecond: 1000 },
    },
  };
});

const fetchMock = vi.fn<typeof fetch>();
const respond = (body: unknown, status = 200) =>
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify(body), { status }),
  );
const sent = (call = 0) => {
  const [url, init] = fetchMock.mock.calls[call] ?? [];
  // The clients always pass a string URL and a string body.
  return { url: url as string, init };
};

beforeEach(() => {
  vi.stubEnv("DATABASE_URL", "postgres://app:app@localhost:5432/unused");
  vi.stubEnv("ANILIST_RPM", "60000");
  vi.stubEnv("MAL_CLIENT_ID", "test-client-id");
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe("AniList client", () => {
  it("asks for exactly the fixture query's media fields", () => {
    const fixture = readFileSync(
      "tests/fixtures/providers/anilist/query.graphql",
      "utf8",
    );
    const start = fixture.indexOf("{", fixture.indexOf("media(")) + 1;
    let depth = 1;
    let end = start;
    while (depth) depth += { "{": 1, "}": -1 }[fixture[end++] ?? ""] ?? 0;
    const squash = (s: string) => s.replace(/\s+/g, " ").trim();
    expect(squash(ANILIST_MEDIA_FIELDS)).toBe(
      squash(fixture.slice(start, end - 1)),
    );
  });

  it("fetches a page by id_in and counts items that fail to parse", async () => {
    const page = readFixture("anilist/page-ids.json") as {
      data: { Page: { media: unknown[] } };
    };
    page.data.Page.media.push({ id: 999, type: "ANIME" });
    respond(page);
    const result = await fetchAnilistPage({ ids: [1, 5, 999] });
    expect(result.records).toHaveLength(6);
    expect(result.failed).toBe(1);
    expect(result.hasNextPage).toBe(false);
    const body = JSON.parse(sent().init?.body as string) as {
      query: string;
      variables: unknown;
    };
    expect(body.variables).toEqual({ perPage: 50, ids: [1, 5, 999] });
    expect(body.query).toContain(
      "media(id_in: $ids, status: $status, sort: ID_DESC)",
    );
  });

  it("returns the highest ID and throws on a non-retryable error", async () => {
    respond({ data: { Page: { media: [{ id: 218228 }] } } });
    await expect(fetchAnilistMaxId()).resolves.toBe(218228);
    respond({ errors: [{ message: "Page depth exceeds maximum" }] }, 400);
    await expect(fetchAnilistPage({ page: 101 })).rejects.toThrow(
      /AniList HTTP 400: .*Page depth/,
    );
  });
});

describe("MAL client", () => {
  it("fetches one title with the client ID, and throws a 404 as a bad-ID error", async () => {
    respond(readFixture("mal/anime-1.json"));
    const found = await fetchMalMedia("anime", 1);
    expect(found).toMatchObject({ failed: 0, records: [{ kind: "anime" }] });
    const { url, init } = sent();
    expect(url).toMatch(
      /^https:\/\/api\.myanimelist\.net\/v2\/anime\/1\?fields=/,
    );
    expect(decodeURIComponent(url)).toContain("related_anime,related_manga");
    expect(new Headers(init?.headers).get("X-MAL-CLIENT-ID")).toBe(
      "test-client-id",
    );

    respond({ error: "not_found" }, 404);
    const missing = fetchMalMedia("manga", 7);
    await expect(missing).rejects.toBeInstanceOf(ProviderHttpError);
    await expect(missing).rejects.toMatchObject({ status: 404 });
  });

  it("follows season paging only within MAL's API", async () => {
    const node = readFixture("mal/anime-52991.json");
    const base = "https://api.myanimelist.net/v2/anime/season/2026/fall";
    respond({ data: [{ node }], paging: { next: `${base}?offset=500` } });
    respond({ data: [{ node }], paging: { next: "https://evil.example/x" } });
    const season = await fetchMalSeason(2026, "fall");
    expect(season.records).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sent(0).url).toMatch(
      /season\/2026\/fall\?nsfw=true&limit=500&fields=/,
    );
    expect(sent(1).url).toBe(`${base}?offset=500`);
  });
});

describe("offline-DB client", () => {
  it("streams the zstd release, skipping the licence header and counting junk lines", async () => {
    const sample = readFileSync(
      "tests/fixtures/providers/offline-db/sample.jsonl",
      "utf8",
    );
    fetchMock.mockResolvedValueOnce(
      new Response(Uint8Array.from(zstdCompressSync(`${sample}not json\n`))),
    );
    const batches = [];
    for await (const batch of offlineDbBatches()) batches.push(batch);
    expect(batches).toHaveLength(1);
    expect(batches[0]?.records).toHaveLength(5);
    expect(batches[0]?.failed).toBe(1);
    expect(sent().url).toContain("/releases/download/2026-27/");
  });
});

describe("youtubeIdFromUrl", () => {
  it("reads youtu.be, watch?v= and /embed/, and nothing else", async () => {
    const { youtubeIdFromUrl } = await import("@/server/providers/shared");
    expect(youtubeIdFromUrl("https://youtu.be/LHtdKWJdif4")).toBe(
      "LHtdKWJdif4",
    );
    expect(
      youtubeIdFromUrl("https://m.youtube.com/watch?v=KKzmOh4SuBc&t=3"),
    ).toBe("KKzmOh4SuBc");
    expect(
      youtubeIdFromUrl("https://www.youtube-nocookie.com/embed/KKzmOh4SuBc"),
    ).toBe("KKzmOh4SuBc");
    expect(
      youtubeIdFromUrl("https://evil.example/watch?v=KKzmOh4SuBc"),
    ).toBeNull();
    expect(youtubeIdFromUrl("https://youtu.be/short")).toBeNull();
    expect(youtubeIdFromUrl("not a url")).toBeNull();
  });
});
