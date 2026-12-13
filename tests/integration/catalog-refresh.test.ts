import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  enrichMal,
  refreshFinished,
  refreshReleasing,
  refreshSeasonal,
} from "@/server/catalog/refresh";
import { startImportRun, upsertBatch } from "@/server/catalog/service";
import { db } from "@/server/db/client";
import { fetchAnilistPage } from "@/server/providers/anilist/client";
import { ProviderHttpError } from "@/server/providers/fetch";
import { anilistAdapter } from "@/server/providers/anilist/normalize";
import { fetchMalMedia, fetchMalSeason } from "@/server/providers/mal/client";
import { malAdapters } from "@/server/providers/mal/normalize";
import type { NormalizedMedia } from "@/server/providers/types";
import { anilistItems, readFixture } from "../fixtures/providers/read";

// A short outage streak, so the 9 MAL IDs can reach it (vi.mock is hoisted: no top-level constant).
vi.mock("@/config", async (importOriginal) => {
  const { config } = await importOriginal<typeof import("@/config")>();
  return {
    config: { ...config, catalog: { ...config.catalog, outageStreak: 3 } },
  };
});
vi.mock("@/server/providers/anilist/client", () => ({
  ANILIST_MAX_ENTRIES: 5000,
  fetchAnilistPage: vi.fn(),
}));
vi.mock("@/server/providers/mal/client", () => ({
  fetchMalMedia: vi.fn(),
  fetchMalSeason: vi.fn(),
}));

const empty = { records: [], failed: 0 };
const anilist = anilistItems().map((item) =>
  anilistAdapter.normalize(anilistAdapter.parse(item)),
);
/** A MAL title no AniList fixture links to (the MAL fixtures all overlap AniList's). */
const malOnly: NormalizedMedia = (() => {
  const r = malAdapters.anime.normalize(
    malAdapters.anime.parse(readFixture("mal/anime-1.json")),
  );
  return {
    ...r,
    externalIds: [{ provider: "mal", kind: "anime", id: 999999 }],
    relations: [],
  };
})();

const query = async <T extends Record<string, unknown>>(
  q: ReturnType<typeof sql>,
) => [...(await db().execute<T>(q))];
const runs = () =>
  query<{ provider: string; job: string; finished: boolean }>(
    sql`SELECT provider, notes ->> 'job' AS job, finished_at IS NOT NULL AS finished FROM import_run
        WHERE id > 2 ORDER BY id`,
  );
const unstamped = async (provider: string) =>
  (
    await query<{ id: number }>(
      sql`SELECT external_id AS id FROM media_external_id
          WHERE provider = ${provider}::provider AND fetched_at IS NULL ORDER BY 1`,
    )
  ).map((r) => r.id);
const failedRecords = async () =>
  (
    await query<{ failed: unknown }>(
      sql`SELECT notes -> 'failedRecords' AS failed FROM import_run WHERE id > 2 ORDER BY id`,
    )
  ).map((r) => r.failed);
const http = (status: number) =>
  new ProviderHttpError(status, `HTTP ${String(status)}: x`);
/** fetchMalMedia: `status` for the listed IDs, an empty answer for the rest. */
const malFails = (status: number, ids: number[]) =>
  vi
    .mocked(fetchMalMedia)
    .mockImplementation((_kind, id) =>
      ids.includes(id) ? Promise.reject(http(status)) : Promise.resolve(empty),
    );
const malCalls = () =>
  vi
    .mocked(fetchMalMedia)
    .mock.calls.map(([kind, id]) => `${kind}:${String(id)}`);

beforeEach(async () => {
  vi.clearAllMocks();
  vi.mocked(fetchAnilistPage).mockResolvedValue({
    ...empty,
    hasNextPage: false,
  });
  vi.mocked(fetchMalMedia).mockResolvedValue(empty);
  await db().execute(
    sql`TRUNCATE media, genre, tag, organization, person, import_run RESTART IDENTITY CASCADE`,
  );
  // Runs 1–2: the catalog as the seeds left it (AniList records + their MAL cross-IDs, nothing fetched yet).
  await upsertBatch(await startImportRun("anilist", "catalog_seed"), anilist);
  await upsertBatch(await startImportRun("mal", "catalog_seed"), [malOnly]);
  await db().execute(sql`UPDATE media_external_id SET fetched_at = NULL`);
  await db().execute(sql`UPDATE media SET status = 'releasing'
    WHERE id = (SELECT media_id FROM media_external_id WHERE provider = 'mal' AND external_id = 999999)`);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("enrichMal", () => {
  it("backfills every MAL ID once: releasing/upcoming first, then by popularity", async () => {
    expect(
      await enrichMal({ signal: new AbortController().signal }),
    ).toMatchObject({
      mode: "backfill",
      fetched: 9,
    });
    expect(malCalls()).toEqual([
      "anime:999999", // releasing; MAL-only, with Cowboy Bebop's MAL popularity
      "manga:2", // releasing, popularity 246987
      "manga:13", // releasing, 234755
      "anime:61990", // not yet released, 77081
      "anime:52991", // finished, 489088
      "anime:1",
      "manga:121496",
      "anime:5",
      "manga:89357",
    ]);
    expect(await unstamped("mal")).toEqual([]);
    expect(await runs()).toEqual([
      { provider: "mal", job: "catalog_enrich_mal", finished: true },
    ]);
  });

  it("after the backfill, works only on the re-enrich weekday and only on stale IDs", async () => {
    await enrichMal({ signal: new AbortController().signal });
    vi.clearAllMocks();
    vi.mocked(fetchMalMedia).mockResolvedValue(empty);
    // Stamps are written on the fake clock's Saturday: the staleness cutoff is computed from the faked Date,
    // so SQL now() (the real clock) would put every stamp in the fake future and nothing would ever be stale.
    const saturday = new Date("2026-10-17T16:00:00Z");
    const fortyDaysEarlier = new Date(saturday.getTime() - 40 * 86_400_000);
    await db().execute(sql`UPDATE media_external_id
      SET fetched_at = CASE WHEN external_id = 5 THEN ${fortyDaysEarlier.toISOString()}::timestamptz
                            ELSE ${saturday.toISOString()}::timestamptz END
      WHERE provider = 'mal'`);

    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-14T05:00:00Z")); // Wednesday 12:00 WIB
    expect(
      await enrichMal({ signal: new AbortController().signal }),
    ).toHaveProperty("skipped");
    expect(fetchMalMedia).not.toHaveBeenCalled();

    vi.setSystemTime(saturday); // Saturday 23:00 WIB
    expect(
      await enrichMal({ signal: new AbortController().signal }),
    ).toMatchObject({
      mode: "stale",
      fetched: 1,
    });
    expect(malCalls()).toEqual(["anime:5"]);
  });

  it("keeps the progress of an aborted run", async () => {
    const abort = new AbortController();
    vi.mocked(fetchMalMedia)
      .mockResolvedValueOnce(empty)
      .mockImplementationOnce(() => {
        abort.abort(); // SIGTERM during the second request
        return Promise.resolve(empty);
      });
    await expect(enrichMal({ signal: abort.signal })).rejects.toThrow();
    expect(await unstamped("mal")).toHaveLength(9 - 2);
    expect(await runs()).toEqual([
      { provider: "mal", job: "catalog_enrich_mal", finished: false },
    ]);
  });
});

describe("fetch failures (03, bad ID or outage)", () => {
  const signal = new AbortController().signal;

  it("notes a bad MAL ID (4xx), marks it fetched and goes on", async () => {
    malFails(404, [13]);
    await enrichMal({ signal });
    expect(malCalls()).toHaveLength(9);
    expect(await unstamped("mal")).toEqual([]);
    expect(await failedRecords()).toEqual([
      [
        {
          provider: "mal",
          kind: "manga",
          externalId: 13,
          error: "HTTP 404: x",
        },
      ],
    ]);
  });

  it("fails the job on a MAL outage (5xx), leaving the ID unfetched for the retry", async () => {
    malFails(503, [13]);
    await expect(enrichMal({ signal })).rejects.toThrow("HTTP 503");
    expect(malCalls()).toEqual(["anime:999999", "manga:2", "manga:13"]);
    expect(await unstamped("mal")).toEqual([
      1, 5, 13, 52991, 61990, 89357, 121496,
    ]);
    expect(await failedRecords()).toEqual([null]);
  });

  it("treats outageStreak IDs in a row failing alike as an outage, and records none of them", async () => {
    malFails(403, [2, 13, 61990]);
    await expect(enrichMal({ signal })).rejects.toThrow(/outage/);
    expect(await unstamped("mal")).toEqual([
      1, 2, 5, 13, 52991, 61990, 89357, 121496,
    ]);
    expect(await failedRecords()).toEqual([null]);
  });

  it("fetches a failed AniList page one ID at a time: a bad ID is noted and stamped", async () => {
    vi.mocked(fetchAnilistPage).mockImplementation(({ ids = [] }) =>
      ids.includes(30013)
        ? Promise.reject(http(400))
        : Promise.resolve({ ...empty, hasNextPage: false }),
    );
    await refreshReleasing({ signal });
    expect(vi.mocked(fetchAnilistPage).mock.calls).toEqual([
      [{ ids: [30002, 30013, 195539] }],
      [{ ids: [30002] }],
      [{ ids: [30013] }],
      [{ ids: [195539] }],
    ]);
    expect(await unstamped("anilist")).toEqual([1, 5, 94970, 105398, 154587]);
    expect((await failedRecords())[0]).toEqual([
      expect.objectContaining({
        provider: "anilist",
        externalId: 30013,
        error: "HTTP 400: x",
      }),
    ]);
  });
});

describe("refreshReleasing", () => {
  it("re-fetches what is releasing or upcoming: AniList by id_in, MAL for every such anime and MAL-only manga", async () => {
    await refreshReleasing({ signal: new AbortController().signal });
    expect(vi.mocked(fetchAnilistPage).mock.calls).toEqual([
      [{ ids: [30002, 30013, 195539] }],
    ]);
    // MAL owns the facts (03): the upcoming anime with AniList 195539 is asked too; the releasing
    // manga with AniList IDs (MAL 2, 13) wait for the 28-day MAL enrich.
    expect([...malCalls()].sort()).toEqual(["anime:61990", "anime:999999"]);
    expect(await unstamped("anilist")).toEqual([1, 5, 94970, 105398, 154587]);
    expect(await runs()).toEqual([
      { provider: "anilist", job: "catalog_refresh_releasing", finished: true },
      { provider: "mal", job: "catalog_refresh_releasing", finished: true },
    ]);
  });
});

describe("refreshFinished", () => {
  it("re-fetches finished AniList titles by popularity, skipping recently fetched ones", async () => {
    await db().execute(sql`UPDATE media_external_id SET fetched_at = now()
      WHERE provider = 'anilist' AND external_id = 1`);
    await refreshFinished({ signal: new AbortController().signal });
    expect(vi.mocked(fetchAnilistPage).mock.calls).toEqual([
      [{ ids: [154587, 105398, 5, 94970] }],
    ]);
  });
});

describe("refreshSeasonal", () => {
  it("imports MAL's current and next season, then AniList's upcoming list", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-31T18:00:00Z")); // 2027-01-01 01:00 WIB
    const upcoming = anilist.filter(
      (r) => r.fields.status === "not_yet_released",
    );
    vi.mocked(fetchMalSeason).mockResolvedValue({
      records: [malOnly],
      failed: 0,
    });
    vi.mocked(fetchAnilistPage).mockResolvedValue({
      records: upcoming,
      failed: 0,
      hasNextPage: false,
    });
    await refreshSeasonal({ signal: new AbortController().signal });
    expect(vi.mocked(fetchMalSeason).mock.calls).toEqual([
      [2027, "winter"],
      [2027, "spring"],
    ]);
    expect(vi.mocked(fetchAnilistPage).mock.calls).toEqual([
      [{ status: "NOT_YET_RELEASED", page: 1 }],
    ]);
    expect(await runs()).toEqual([
      { provider: "mal", job: "catalog_seasonal", finished: true },
      { provider: "anilist", job: "catalog_seasonal", finished: true },
    ]);
  });
});
