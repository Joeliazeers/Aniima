import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { seedAnilist, seedOffline } from "@/server/catalog/seed";
import { db } from "@/server/db/client";
import {
  fetchAnilistMaxId,
  fetchAnilistPage,
} from "@/server/providers/anilist/client";
import { anilistAdapter } from "@/server/providers/anilist/normalize";
import { ProviderHttpError } from "@/server/providers/fetch";
import { offlineDbBatches } from "@/server/providers/offline-db/client";
import { offlineDbAdapter } from "@/server/providers/offline-db/normalize";
import { anilistItems, readFixtureLines } from "../fixtures/providers/read";

vi.mock("@/server/providers/anilist/client", () => ({
  fetchAnilistMaxId: vi.fn(),
  fetchAnilistPage: vi.fn(),
}));
vi.mock("@/server/providers/offline-db/client", () => ({
  offlineDbBatches: vi.fn(),
}));

const anilist = anilistItems().map((item) =>
  anilistAdapter.normalize(anilistAdapter.parse(item)),
);
const ownId = (r: (typeof anilist)[number]) =>
  r.externalIds.find((id) => id.provider === "anilist")?.id;
const FAILING_ID = 77; // stands for an AniList item that does not parse

/** The fixtures with IDs 1 and 5 fall in the first page of a sweep up to 120. */
function serveAnilist(maxId = 120, extra: typeof anilist = []) {
  vi.mocked(fetchAnilistMaxId).mockResolvedValue(maxId);
  vi.mocked(fetchAnilistPage).mockImplementation(({ ids = [] }) =>
    Promise.resolve({
      records: [...anilist, ...extra].filter((r) =>
        ids.includes(ownId(r) ?? 0),
      ),
      failed: ids.includes(FAILING_ID) ? 1 : 0,
      hasNextPage: false,
    }),
  );
}
const requestedRanges = () =>
  vi
    .mocked(fetchAnilistPage)
    .mock.calls.map(([v]) => [v.ids?.[0], v.ids?.at(-1)]);

const query = async <T extends Record<string, unknown>>(
  q: ReturnType<typeof sql>,
) => [...(await db().execute<T>(q))];
const runs = () =>
  query<{
    id: string;
    provider: string;
    finished: boolean;
    cursor: string | null;
    inserted: number;
    failed: number;
  }>(sql`SELECT id, provider, finished_at IS NOT NULL AS finished, notes ->> 'cursor' AS cursor,
           inserted, failed FROM import_run ORDER BY id`);

beforeEach(async () => {
  vi.clearAllMocks();
  await db().execute(
    sql`TRUNCATE media, genre, tag, organization, person, import_run RESTART IDENTITY CASCADE`,
  );
});

describe("seedAnilist", () => {
  it("sweeps 1…max in id_in pages, stamps fetched_at on what it fetched, and finishes the run", async () => {
    serveAnilist();
    const result = await seedAnilist({ signal: new AbortController().signal });
    expect(requestedRanges()).toEqual([
      [1, 50],
      [51, 100],
      [101, 120],
    ]);
    expect(result).toMatchObject({ lastId: 120, maxId: 120, records: 2 });
    expect(await runs()).toEqual([
      expect.objectContaining({
        provider: "anilist",
        finished: true,
        cursor: "120",
        inserted: 2,
        failed: 1,
      }),
    ]);
    const fetched = await query<{ provider: string; stamped: boolean }>(
      sql`SELECT provider, bool_and(fetched_at IS NOT NULL) AS stamped
          FROM media_external_id GROUP BY provider ORDER BY provider`,
    );
    // AniList IDs were fetched; the MAL cross-IDs they carried were not (MAL enrich does those).
    expect(fetched).toEqual([
      { provider: "mal", stamped: false },
      { provider: "anilist", stamped: true },
    ]);
  });

  it("resumes the unfinished run from its cursor after an abort", async () => {
    serveAnilist();
    const abort = new AbortController();
    vi.mocked(fetchAnilistPage).mockImplementationOnce((variables) => {
      abort.abort(); // e.g. SIGTERM while the first page is in flight
      return Promise.resolve({
        records: anilist.filter((r) => variables.ids?.includes(ownId(r) ?? 0)),
        failed: 0,
        hasNextPage: false,
      });
    });
    await expect(seedAnilist({ signal: abort.signal })).rejects.toThrow();
    expect(await runs()).toEqual([
      expect.objectContaining({ finished: false, cursor: "50", inserted: 2 }),
    ]);

    await seedAnilist({ signal: new AbortController().signal });
    expect(requestedRanges()).toEqual([
      [1, 50],
      [51, 100],
      [101, 120],
    ]);
    expect(await runs()).toEqual([
      expect.objectContaining({ id: "1", finished: true, cursor: "120" }),
    ]);
  });

  it("skips a record Postgres rejects, notes it as failed, and finishes the sweep", async () => {
    // Prod: a date Postgres refuses (22008) killed the whole page, and every retry hit it again.
    const [bebop] = anilist;
    if (!bebop) throw new Error("no AniList fixture");
    const rejected = {
      ...bebop,
      externalIds: [
        { provider: "anilist" as const, kind: "anime" as const, id: 30 },
      ],
      fields: { ...bebop.fields, endDate: "2016-06-31" },
    };
    serveAnilist(120, [rejected]);

    await seedAnilist({ signal: new AbortController().signal });

    expect(await runs()).toEqual([
      expect.objectContaining({
        finished: true,
        cursor: "120",
        inserted: 2,
        failed: 2, // FAILING_ID's parse error + the rejected record
      }),
    ]);
    const [notes] = await query<{ failed: unknown }>(
      sql`SELECT notes -> 'failedRecords' AS failed FROM import_run`,
    );
    expect(notes?.failed).toEqual([
      {
        provider: "anilist",
        kind: "anime",
        externalId: 30,
        error: expect.stringContaining("22008") as unknown,
      },
    ]);
  });

  it("fetches a failed page's IDs one by one, notes the bad one, and keeps sweeping", async () => {
    serveAnilist();
    const serve = vi.mocked(fetchAnilistPage).getMockImplementation();
    vi.mocked(fetchAnilistPage).mockImplementation((variables) =>
      variables.ids?.includes(5)
        ? Promise.reject(new ProviderHttpError(400, "AniList HTTP 400: x"))
        : (serve?.(variables) ?? Promise.reject(new Error("no mock"))),
    );

    await seedAnilist({ signal: new AbortController().signal });

    expect(requestedRanges()).toEqual([
      [1, 50],
      ...Array.from({ length: 50 }, (_, i) => [i + 1, i + 1]),
      [51, 100],
      [101, 120],
    ]);
    expect(await runs()).toEqual([
      expect.objectContaining({
        finished: true,
        cursor: "120",
        inserted: 1,
        failed: 2, // FAILING_ID's parse error + bad ID 5
      }),
    ]);
    const [notes] = await query<{ failed: unknown }>(
      sql`SELECT notes -> 'failedRecords' AS failed FROM import_run`,
    );
    expect(notes?.failed).toEqual([
      { provider: "anilist", externalId: 5, error: "AniList HTTP 400: x" },
    ]);
  });

  it("never saves a cursor past IDs it still holds when an outage follows", async () => {
    serveAnilist();
    const serve = vi.mocked(fetchAnilistPage).getMockImplementation();
    // 49 and 50 fail like bad IDs, then everything from 51 on fails the same way: an outage.
    vi.mocked(fetchAnilistPage).mockImplementation((variables) =>
      variables.ids?.some((id) => id >= 49)
        ? Promise.reject(new ProviderHttpError(400, "AniList HTTP 400: x"))
        : (serve?.(variables) ?? Promise.reject(new Error("no mock"))),
    );

    await expect(
      seedAnilist({ signal: new AbortController().signal }),
    ).rejects.toThrow(/outage/);

    expect(await runs()).toEqual([
      expect.objectContaining({ finished: false, cursor: "48", failed: 0 }),
    ]);
  });

  it("stops after whole pages once --limit is reached and stays resumable", async () => {
    serveAnilist();
    await seedAnilist({ signal: new AbortController().signal, limit: 1 });
    expect(requestedRanges()).toEqual([[1, 50]]);
    expect(await runs()).toEqual([
      expect.objectContaining({ finished: false, cursor: "50" }),
    ]);
  });
});

/** Yields like the real download: one batch per tick. */
async function* stream<T>(items: T[]) {
  for (const item of items) yield await Promise.resolve(item);
}

describe("seedOffline", () => {
  const records = readFixtureLines("offline-db/sample.jsonl")
    .slice(1)
    .map((line) => offlineDbAdapter.normalize(offlineDbAdapter.parse(line)));

  beforeEach(() => {
    vi.mocked(offlineDbBatches).mockImplementation(() =>
      stream([
        { records: records.slice(0, 3), failed: 0 },
        { records: records.slice(3), failed: 1 },
      ]),
    );
  });

  it("imports every batch, counts failures and finishes the run", async () => {
    expect(
      await seedOffline({ signal: new AbortController().signal }),
    ).toMatchObject({ records: 5 });
    expect(await runs()).toEqual([
      expect.objectContaining({
        provider: "offline_db",
        finished: true,
        inserted: 5,
        failed: 1,
      }),
    ]);
  });

  it("stops at --limit records", async () => {
    await seedOffline({ signal: new AbortController().signal, limit: 4 });
    expect(await runs()).toEqual([
      expect.objectContaining({ inserted: 4, failed: 1 }),
    ]);
  });
});
