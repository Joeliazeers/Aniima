import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db/client";
import { ProviderHttpError } from "@/server/providers/fetch";

// The PV backfill against the test DB; the MAL call is mocked (no network).
const fetchMalVideos = vi.hoisted(() => vi.fn());
vi.mock("@/server/providers/mal/client", () => ({
  fetchMalVideos,
  fetchMalMedia: vi.fn(),
  fetchMalSeason: vi.fn(),
}));

const { enrichMalVideos } = await import("@/server/catalog/refresh");
const signal = new AbortController().signal;

async function addAnime(title: string, malId: number, popularity: number) {
  const [row] = await db().execute<{ id: string }>(sql`
    INSERT INTO media (kind, format, title_romaji, status, popularity, visibility)
    VALUES ('anime', 'tv', ${title}, 'finished', ${popularity}, 'public') RETURNING id`);
  const id = Number(row?.id);
  await db().execute(
    sql`INSERT INTO media_external_id (provider, kind, external_id, media_id) VALUES ('mal', 'anime', ${malId}, ${id})`,
  );
  return id;
}
const videosOf = async (id: number) =>
  (
    await db().execute<{ v: unknown }>(
      sql`SELECT mal_videos AS v FROM media WHERE id = ${id}`,
    )
  )[0]?.v;

let popular = 0;
let obscure = 0;
let gone = 0;
let done = 0;

beforeEach(async () => {
  vi.clearAllMocks();
  await db().execute(sql`TRUNCATE media RESTART IDENTITY CASCADE`);
  obscure = await addAnime("Obscure", 2, 1);
  popular = await addAnime("Popular", 1, 100);
  gone = await addAnime("Gone", 3, 50);
  done = await addAnime("Done", 4, 999);
  await db().execute(
    sql`UPDATE media SET mal_videos = '[]'::jsonb WHERE id = ${done}`,
  );
});

describe("enrichMalVideos (integration)", () => {
  it("asks only titles never asked, most popular first; none found or gone is [], not asked again", async () => {
    fetchMalVideos.mockImplementation((malId: number) => {
      if (malId === 3)
        return Promise.reject(new ProviderHttpError(404, "MAL HTTP 404"));
      return Promise.resolve(
        malId === 1 ? [{ youtubeId: "KKzmOh4SuBc", title: "PV 1" }] : [],
      );
    });
    expect(await enrichMalVideos({ signal })).toEqual({
      asked: 3,
      withVideos: 1,
    });
    expect(fetchMalVideos.mock.calls.map((c: unknown[]) => c[0])).toEqual([
      1, 3, 2,
    ]);
    expect(await videosOf(popular)).toEqual([
      { youtubeId: "KKzmOh4SuBc", title: "PV 1" },
    ]);
    expect(await videosOf(obscure)).toEqual([]);
    expect(await videosOf(gone)).toEqual([]);

    fetchMalVideos.mockClear();
    expect(await enrichMalVideos({ signal })).toEqual({
      asked: 0,
      withVideos: 0,
    });
    expect(fetchMalVideos).not.toHaveBeenCalled();
  });

  it("honors --limit, and a run that keeps failing stops with the rest still unasked", async () => {
    fetchMalVideos.mockResolvedValue([]);
    await enrichMalVideos({ signal, limit: 1 });
    expect(fetchMalVideos).toHaveBeenCalledTimes(1);

    for (let i = 10; i < 20; i += 1) await addAnime(`T${String(i)}`, i, 1);
    fetchMalVideos.mockReset();
    fetchMalVideos.mockRejectedValue(
      new ProviderHttpError(503, "MAL HTTP 503"),
    );
    await expect(enrichMalVideos({ signal })).rejects.toThrow("MAL HTTP 503");
    expect(fetchMalVideos).toHaveBeenCalledTimes(5);
    expect(await videosOf(obscure)).toBeNull();
  });
});
