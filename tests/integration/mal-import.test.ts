import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { config } from "@/config";
import { db } from "@/server/db/client";
import { ProviderHttpError } from "@/server/providers/fetch";
import type { AnilistListEntry } from "@/server/providers/anilist/user-list";
import type { MalListEntry } from "@/server/providers/mal/user-list";

// The whole import against the test DB; MAL, the catalog fetch and pg-boss are mocked (no network).
const mocks = vi.hoisted(() => ({
  fetchMalUserList: vi.fn(),
  fetchAnilistUserList: vi.fn(),
  fetchMissingMal: vi.fn(),
  fetchMissingAnilist: vi.fn(),
  sendUserJob: vi.fn(),
}));
vi.mock("@/server/providers/mal/user-list", async (original) => ({
  ...(await original<typeof import("@/server/providers/mal/user-list")>()),
  fetchMalUserList: mocks.fetchMalUserList,
}));
vi.mock("@/server/providers/anilist/user-list", async (original) => ({
  ...(await original<typeof import("@/server/providers/anilist/user-list")>()),
  fetchAnilistUserList: mocks.fetchAnilistUserList,
}));
vi.mock("@/server/catalog/refresh", () => ({
  fetchMissingMal: mocks.fetchMissingMal,
  fetchMissingAnilist: mocks.fetchMissingAnilist,
}));
vi.mock("@/server/jobs/queue", () => ({ sendUserJob: mocks.sendUserJob }));

const { startImport, runImport, failOrphanedJobs } =
  await import("@/server/mal/import");
const { getEntry } = await import("@/server/list/service");
const { malJobs } = await import("@/server/mal/jobs-view");

const signal = new AbortController().signal;
const xml = readFileSync("tests/fixtures/providers/mal/userlist.xml");

async function addMedia(
  kind: "anime" | "manga",
  title: string,
  malId: number,
  total: number | null,
) {
  const [row] = await db().execute<{ id: string }>(sql`
    INSERT INTO media (kind, format, title_romaji, status, episodes, chapters, visibility)
    VALUES (${kind}, ${kind === "anime" ? "tv" : "manga"}, ${title}, 'finished',
            ${kind === "anime" ? total : null}, ${kind === "manga" ? total : null}, 'public')
    RETURNING id`);
  const id = Number(row?.id);
  await db().execute(sql`
    INSERT INTO media_external_id (provider, kind, external_id, media_id) VALUES ('mal', ${kind}, ${malId}, ${id})`);
  return id;
}

async function lastJob() {
  const [job] = await db().execute<{
    id: string;
    state: string;
    total: number;
    done: number;
    errors: { malId: number }[];
    report: Record<string, unknown>;
  }>(
    sql`SELECT id, state, total, done, errors, report FROM user_job WHERE user_id = 'i1' ORDER BY id DESC LIMIT 1`,
  );
  if (!job) throw new Error("no job");
  return { ...job, id: Number(job.id) };
}

let bebop = 0;
let frieren = 0;

beforeEach(async () => {
  vi.clearAllMocks();
  await db().execute(sql`TRUNCATE media RESTART IDENTITY CASCADE`);
  await db().execute(sql`DELETE FROM "user" WHERE id = 'i1'`);
  await db().execute(
    sql`INSERT INTO "user" (id, display_name, email, username) VALUES ('i1','i1','i1@users.invalid','i1')`,
  );
  bebop = await addMedia("anime", "Cowboy Bebop", 1, 26);
  frieren = await addMedia("anime", "Sousou no Frieren", 52991, 28);
  // The movie (MAL 5) is missing until the catalog fetch "finds" it; Berserk (manga 2) never turns up.
  mocks.fetchMissingMal.mockImplementation(
    async (keys: { kind: string; id: number }[]) => {
      if (keys.some((k) => k.kind === "anime" && k.id === 5))
        await addMedia("anime", "Cowboy Bebop: Tengoku no Tobira", 5, 1);
    },
  );
});

const malDefaults = { ...config.mal };
afterEach(() => {
  Object.assign(config.mal, malDefaults);
});

describe("MAL import (integration)", () => {
  it("XML (gzipped): fills the list, fetches missing titles, reports what it couldn't take", async () => {
    expect(
      await startImport("i1", { source: "xml", file: gzipSync(xml) }),
    ).toEqual({ ok: true });
    const queued = await lastJob();
    expect(mocks.sendUserJob).toHaveBeenCalledWith("mal_import", queued.id);
    expect(await startImport("i1", { source: "xml", file: xml })).toEqual({
      ok: false,
      error: "busy",
    });

    const report = await runImport(queued.id, signal);
    expect(mocks.fetchMissingMal).toHaveBeenCalledWith(
      [{ provider: "mal", kind: "anime", id: 5 }],
      signal,
    );
    expect(report).toMatchObject({
      source: "xml",
      inserted: 3,
      updated: 0,
      kept: 0,
      failed: 1,
      skippedInFile: 1,
      perStatus: { anime: { completed: 1, paused: 1, planning: 1 }, manga: {} },
    });
    const job = await lastJob();
    expect(job).toMatchObject({ state: "partial", total: 4, done: 4 });
    expect(job.errors.map((e) => e.malId)).toEqual([2]);
    expect(await getEntry("i1", bebop)).toMatchObject({
      status: "completed",
      progress: 26,
      score: 9,
      repeatCount: 2,
      notes: "Rewatch with <friends> & family",
    });
    // XML only fills: a second import keeps what's there.
    await db().execute(
      sql`UPDATE list_entry SET progress = 3 WHERE media_id = ${frieren}`,
    );
    await startImport("i1", { source: "xml", file: xml });
    expect(await runImport((await lastJob()).id, signal)).toMatchObject({
      inserted: 0,
      kept: 3,
    });
    expect((await getEntry("i1", frieren))?.progress).toBe(3);
  });

  it("username: newer MAL entries win, older ones are kept, and the row records MAL's time", async () => {
    const entry = (
      malId: number,
      progress: number,
      updatedAt: string,
    ): MalListEntry => ({
      kind: "anime",
      malId,
      title: null,
      status: "watching",
      score: null,
      progress,
      progressVolumes: 0,
      isRepeating: false,
      repeatCount: 0,
      startedAt: null,
      finishedAt: null,
      notes: null,
      updatedAt,
    });
    await db().execute(sql`
      INSERT INTO list_entry (user_id, media_id, status, progress, updated_at) VALUES
        ('i1', ${bebop}, 'current', 1, '2026-01-01'), ('i1', ${frieren}, 'current', 9, '2026-09-01')`);
    mocks.fetchMalUserList.mockImplementation((kind: string) =>
      Promise.resolve(
        kind === "anime"
          ? [
              entry(1, 20, "2026-05-01T00:00:00Z"),
              entry(52991, 2, "2026-05-01T00:00:00Z"),
            ]
          : [],
      ),
    );
    await startImport("i1", { source: "username", username: "someone" });
    expect(await runImport((await lastJob()).id, signal)).toMatchObject({
      inserted: 0,
      updated: 1,
      kept: 1,
    });
    expect((await getEntry("i1", bebop))?.progress).toBe(20);
    expect((await getEntry("i1", frieren))?.progress).toBe(9);
    const [row] = await db().execute<{ u: string; s: string | null }>(
      sql`SELECT updated_at::text u, mal_synced_at::text s FROM list_entry WHERE media_id = ${bebop}`,
    );
    expect(row?.u).toMatch(/^2026-05-01/);
    expect(row?.s).not.toBeNull();
  });

  it("a MAL error fails the job with a message the user can act on; nothing is half-written", async () => {
    mocks.fetchMalUserList.mockRejectedValue(
      new ProviderHttpError(404, "not found"),
    );
    await startImport("i1", { source: "username", username: "nobody" });
    await runImport((await lastJob()).id, signal);
    expect(await lastJob()).toMatchObject({
      state: "failed",
      report: { message: "MyAnimeList has no user called nobody." },
    });
    const [n] = await db().execute<{ n: number }>(
      sql`SELECT count(*)::int n FROM list_entry WHERE user_id = 'i1'`,
    );
    expect(n?.n).toBe(0);
  });

  it("linked import needs a link; a worker crash leaves no job stuck running; a dead queue frees the slot", async () => {
    expect(await startImport("i1", { source: "linked" })).toEqual({
      ok: false,
      error: "not_linked",
    });
    await startImport("i1", { source: "xml", file: xml });
    await db().execute(
      sql`UPDATE user_job SET state = 'running' WHERE user_id = 'i1'`,
    );
    expect(await failOrphanedJobs()).toBe(1);
    expect((await lastJob()).state).toBe("failed");
    mocks.sendUserJob.mockRejectedValueOnce(new Error("queue not found"));
    expect(await startImport("i1", { source: "xml", file: xml })).toEqual({
      ok: false,
      error: "unavailable",
    });
    expect(await startImport("i1", { source: "xml", file: xml })).toEqual({
      ok: true,
    });
  });

  it("the job view: active while queued, then the parsed report and the entry errors", async () => {
    await startImport("i1", { source: "xml", file: xml });
    expect((await malJobs("i1")).active).toBe(true);
    await runImport((await lastJob()).id, signal);
    const { jobs, active } = await malJobs("i1");
    expect(active).toBe(false);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      kind: "mal_import",
      state: "partial",
      errorCount: 1,
      report: {
        source: "xml",
        inserted: 3,
        perStatus: { anime: { completed: 1 } },
      },
    });
  });

  it("caps an import: refuses an export over the entry limit, fetches only so many missing titles", async () => {
    Object.assign(config.mal, { importMaxEntries: 3 });
    expect(await startImport("i1", { source: "xml", file: xml })).toEqual({
      ok: false,
      error: "too_large",
    });

    // Two titles are missing (anime 5, manga 2); only the first is fetched.
    Object.assign(config.mal, {
      importMaxEntries: 4,
      importMaxMissingFetch: 1,
    });
    await startImport("i1", { source: "xml", file: xml });
    await runImport((await lastJob()).id, signal);
    expect(mocks.fetchMissingMal).toHaveBeenCalledTimes(1);
    expect(mocks.fetchMissingMal).toHaveBeenCalledWith(
      [{ provider: "mal", kind: "anime", id: 5 }],
      signal,
    );
    expect((await lastJob()).errors).toMatchObject([
      { malId: 2, error: "Not in the catalog yet" },
    ]);
  });

  it("refuses files that aren't exports", async () => {
    expect(
      await startImport("i1", { source: "xml", file: Buffer.from("hello") }),
    ).toEqual({ ok: false, error: "bad_file" });
    expect(
      await startImport("i1", {
        source: "xml",
        file: Buffer.from("<myanimelist></myanimelist>"),
      }),
    ).toEqual({ ok: false, error: "empty" });
  });
  it("AniList username: maps AniList's words and IDs, fetches missing titles, says when the user is unknown", async () => {
    const entry = (
      anilistId: number,
      status: AnilistListEntry["status"],
      progress: number,
    ): AnilistListEntry => ({
      kind: "anime",
      anilistId,
      title: `AL ${String(anilistId)}`,
      status,
      score: 8,
      progress,
      progressVolumes: 0,
      isRepeating: status === "REPEATING",
      repeatCount: 0,
      startedAt: null,
      finishedAt: null,
      notes: null,
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    await db().execute(sql`
      INSERT INTO media_external_id (provider, kind, external_id, media_id) VALUES ('anilist', 'anime', 1, ${bebop})`);
    // AniList 77 is not in the catalog until the fetch "finds" it; 99 never turns up.
    mocks.fetchMissingAnilist.mockImplementation(
      async (keys: { id: number }[]) => {
        if (keys.some((k) => k.id === 77)) {
          const id = await addMedia("anime", "Found", 5000, 12);
          await db().execute(sql`
            INSERT INTO media_external_id (provider, kind, external_id, media_id) VALUES ('anilist', 'anime', 77, ${id})`);
        }
      },
    );
    mocks.fetchAnilistUserList.mockImplementation((kind: string) =>
      Promise.resolve(
        kind === "anime"
          ? [
              entry(1, "REPEATING", 5),
              entry(77, "PAUSED", 2),
              entry(99, "COMPLETED", 1),
            ]
          : [],
      ),
    );
    expect(
      await startImport("i1", { source: "anilist", username: "someone" }),
    ).toEqual({ ok: true });
    const queued = await lastJob();
    expect(await runImport(queued.id, signal)).toMatchObject({
      source: "anilist",
      inserted: 2,
      failed: 1,
      perStatus: { anime: { current: 1, paused: 1 }, manga: {} },
    });
    expect(mocks.fetchMissingMal).not.toHaveBeenCalled();
    const job = await lastJob();
    expect(job.state).toBe("partial");
    expect(job.errors).toEqual([
      expect.objectContaining({ malId: 99, provider: "anilist" }),
    ]);
    expect(await getEntry("i1", bebop)).toMatchObject({
      status: "current",
      isRepeating: true,
      progress: 5,
      score: 8,
    });
    expect((await malJobs("i1")).jobs[0]?.site).toBe("AniList");

    mocks.fetchAnilistUserList.mockRejectedValue(
      new ProviderHttpError(404, "AniList HTTP 404"),
    );
    await startImport("i1", { source: "anilist", username: "ghost" });
    await runImport((await lastJob()).id, signal);
    expect(await lastJob()).toMatchObject({
      state: "failed",
      report: { message: "AniList has no user called ghost." },
    });

    mocks.fetchAnilistUserList.mockRejectedValue(
      new ProviderHttpError(
        404,
        'AniList HTTP 404: {"errors":[{"message":"Private User"}]}',
      ),
    );
    await startImport("i1", { source: "anilist", username: "hidden" });
    await runImport((await lastJob()).id, signal);
    expect(await lastJob()).toMatchObject({
      report: { message: "hidden's list isn't public on AniList." },
    });
  });
});
