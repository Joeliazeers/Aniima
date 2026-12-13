import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db/client";
import { fetchAnilistPage } from "@/server/providers/anilist/client";
import { anilistAdapter } from "@/server/providers/anilist/normalize";
import { ProviderHttpError } from "@/server/providers/fetch";
import { fetchMalMedia } from "@/server/providers/mal/client";
import { sendUserJob } from "@/server/jobs/queue";
import { anilistPage } from "../fixtures/providers/read";

vi.mock("@/server/providers/anilist/client", () => ({
  fetchAnilistPage: vi.fn(),
}));
vi.mock("@/server/providers/mal/client", () => ({ fetchMalMedia: vi.fn() }));
vi.mock("@/server/jobs/queue", () => ({ sendUserJob: vi.fn() }));
const { quickAddView, runQuickAdd, saveQuickAdd, startQuickAdd } =
  await import("@/server/admin/quick-add");

// page-upcoming.json: AniList 195539, MAL 61990, not yet released.
const [item] = anilistPage("page-upcoming");
const upcoming = anilistAdapter.normalize(anilistAdapter.parse(item));
const REF = { provider: "anilist", kind: "anime", id: 195539 } as const;
const signal = new AbortController().signal;

const jobIds = async () =>
  (
    await db().execute<{ id: string }>(
      sql`SELECT id FROM user_job WHERE user_id = 'qa1' ORDER BY id`,
    )
  ).map((r) => Number(r.id));

async function fetched() {
  vi.mocked(fetchAnilistPage).mockResolvedValueOnce({
    records: [upcoming],
    failed: 0,
    hasNextPage: false,
  });
  expect(await startQuickAdd("qa1", REF)).toEqual({ ok: true });
  const [jobId] = await jobIds();
  if (jobId === undefined) throw new Error("no job");
  await runQuickAdd(jobId, signal);
  return jobId;
}

beforeEach(async () => {
  vi.mocked(fetchAnilistPage).mockReset();
  vi.mocked(fetchMalMedia).mockReset();
  vi.mocked(sendUserJob).mockReset();
  await db().execute(
    sql`TRUNCATE media, genre, import_run, audit_log RESTART IDENTITY CASCADE`,
  );
  await db().execute(sql`DELETE FROM "user" WHERE id = 'qa1'`);
  await db().execute(sql`
    INSERT INTO "user" (id, display_name, email, username, role)
    VALUES ('qa1','QA','qa1@users.invalid','qa_admin','admin')`);
});

describe("quick add (integration)", () => {
  it("queues, fetches in the worker, previews, then saves exactly the record with an audit line", async () => {
    const jobId = await fetched();
    expect(sendUserJob).toHaveBeenCalledWith("catalog_quick_add", jobId);
    expect(fetchAnilistPage).toHaveBeenCalledWith({ ids: [195539] });

    const view = await quickAddView("qa1");
    expect(view).toMatchObject({
      state: "succeeded",
      matches: [],
      savedMediaId: null,
    });
    expect(view?.record?.fields.titleRomaji).toBe(upcoming.fields.titleRomaji);

    const saved = await saveQuickAdd("qa1", jobId);
    if (!saved.ok) throw new Error(saved.error);
    const [media] = await db().execute<{ title: string; status: string }>(
      sql`SELECT title_romaji AS title, status FROM media WHERE id = ${saved.mediaId}`,
    );
    expect(media).toEqual({
      title: upcoming.fields.titleRomaji,
      status: "not_yet_released",
    });
    // Its own ID carries the hash and fetched_at, so the daily refresh owns it from now on.
    const ids = await db().execute<{
      provider: string;
      hashed: boolean;
      fetched: boolean;
    }>(sql`
      SELECT provider, source_hash IS NOT NULL AS hashed, fetched_at IS NOT NULL AS fetched
      FROM media_external_id WHERE media_id = ${saved.mediaId} ORDER BY provider`);
    expect([...ids]).toEqual([
      { provider: "mal", hashed: false, fetched: false },
      { provider: "anilist", hashed: true, fetched: true },
    ]);
    const [run] = await db().execute<{ job: string; inserted: number }>(
      sql`SELECT notes->>'job' AS job, inserted FROM import_run`,
    );
    expect(run).toEqual({ job: "admin_quick_add", inserted: 1 });
    const [audit] = await db().execute<{
      action: string;
      entity_id: string;
      diff: unknown;
    }>(sql`SELECT action, entity_id, diff FROM audit_log`);
    expect(audit).toEqual({
      action: "create",
      entity_id: String(saved.mediaId),
      diff: {
        source: [null, "anilist 195539"],
        title: [null, upcoming.fields.titleRomaji],
      },
    });

    expect((await quickAddView("qa1"))?.savedMediaId).toBe(saved.mediaId);
    expect(await saveQuickAdd("qa1", jobId)).toEqual({
      ok: false,
      error: "gone",
    });
  });

  it("answers an ID the catalog has at once, without a job", async () => {
    const jobId = await fetched();
    await saveQuickAdd("qa1", jobId);
    const again = await startQuickAdd("qa1", {
      provider: "mal",
      kind: "anime",
      id: 61990,
    });
    expect(again).toMatchObject({
      ok: false,
      error: "exists",
      media: { kind: "anime" },
    });
    expect(await jobIds()).toHaveLength(1);
  });

  it("allows one fetch at a time", async () => {
    expect(await startQuickAdd("qa1", REF)).toEqual({ ok: true });
    expect(await startQuickAdd("qa1", REF)).toEqual({
      ok: false,
      error: "busy",
    });
  });

  it("reports a bad ID, an outage and an empty answer as the job's error", async () => {
    const run = async (
      error: unknown,
      ref: Parameters<typeof startQuickAdd>[1] = REF,
    ) => {
      if (error) vi.mocked(fetchMalMedia).mockRejectedValueOnce(error);
      vi.mocked(fetchAnilistPage).mockResolvedValueOnce({
        records: [],
        failed: 0,
        hasNextPage: false,
      });
      await startQuickAdd("qa1", ref);
      await runQuickAdd((await jobIds()).at(-1) ?? 0, signal);
      return quickAddView("qa1");
    };
    expect(await run(undefined)).toMatchObject({
      state: "failed",
      error: "not_found",
    });
    const mal = { provider: "mal", kind: "manga", id: 2 } as const;
    expect(await run(new ProviderHttpError(404, "gone"), mal)).toMatchObject({
      error: "not_found",
    });
    expect(fetchMalMedia).toHaveBeenLastCalledWith("manga", 2);
    expect(await run(new ProviderHttpError(503, "down"), mal)).toMatchObject({
      error: "unavailable",
    });
  });

  it("refuses to save when the record's IDs meanwhile point to two titles", async () => {
    const jobId = await fetched();
    await db().execute(sql`
      INSERT INTO media (kind, format, title_romaji) VALUES ('anime','tv','A'), ('anime','tv','B')`);
    await db().execute(sql`
      INSERT INTO media_external_id (provider, kind, external_id, media_id)
      VALUES ('anilist','anime',195539,1), ('mal','anime',61990,2)`);
    expect((await quickAddView("qa1"))?.matches).toHaveLength(2);
    expect(await saveQuickAdd("qa1", jobId)).toEqual({
      ok: false,
      error: "conflict",
    });
  });
});
