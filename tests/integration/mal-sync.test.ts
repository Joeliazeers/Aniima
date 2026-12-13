import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db/client";
import { ProviderHttpError } from "@/server/providers/fetch";
import type { MalListEntry } from "@/server/providers/mal/user-list";

const mocks = vi.hoisted(() => ({
  fetchMalUserList: vi.fn(),
  updateMalListStatus: vi.fn(),
  sendUserJob: vi.fn(),
}));
vi.mock("@/server/providers/mal/user-list", async (original) => ({
  ...(await original<typeof import("@/server/providers/mal/user-list")>()),
  fetchMalUserList: mocks.fetchMalUserList,
  updateMalListStatus: mocks.updateMalListStatus,
}));
vi.mock("@/server/jobs/queue", () => ({ sendUserJob: mocks.sendUserJob }));
vi.mock("@/server/mal/link", async (original) => ({
  ...(await original<typeof import("@/server/mal/link")>()),
  withMalToken: (_user: string, call: (token: string) => Promise<unknown>) =>
    call("tok"),
}));

const { startSync, runSync, syncView } = await import("@/server/mal/sync");
const signal = new AbortController().signal;

const remote = (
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

async function lastJobId() {
  const [row] = await db().execute<{ id: string }>(
    sql`SELECT id FROM user_job WHERE user_id = 's1' ORDER BY id DESC LIMIT 1`,
  );
  return Number(row?.id);
}

beforeEach(async () => {
  vi.clearAllMocks();
  await db().execute(sql`TRUNCATE media RESTART IDENTITY CASCADE`);
  await db().execute(sql`DELETE FROM "user" WHERE id = 's1'`);
  await db().execute(
    sql`INSERT INTO "user" (id, display_name, email, username) VALUES ('s1','s1','s1@users.invalid','s1')`,
  );
  await db().execute(sql`
    INSERT INTO mal_link (user_id, mal_user_id, mal_username, access_token_enc, refresh_token_enc, expires_at)
    VALUES ('s1', 1, 'me', '\\x00', '\\x00', now() + interval '30 days')`);
  // 1..4 are on MAL's catalog; 5 is a custom title.
  await db().execute(sql`
    INSERT INTO media (kind, format, title_romaji, status, episodes, visibility, owner_id) VALUES
      ('anime','tv','One','finished',12,'public',NULL), ('anime','tv','Two','finished',12,'public',NULL),
      ('anime','tv','Three','finished',12,'public',NULL), ('anime','tv','Four','finished',12,'public',NULL),
      ('anime','tv','Mine','finished',3,'private','s1')`);
  await db().execute(sql`
    INSERT INTO media_external_id (provider, kind, external_id, media_id) VALUES
      ('mal','anime',101,1), ('mal','anime',102,2), ('mal','anime',103,3), ('mal','anime',104,4)`);
  await db().execute(sql`
    INSERT INTO list_entry (user_id, media_id, status, progress, updated_at) VALUES
      ('s1',1,'current',5,'2026-05-01'), ('s1',2,'current',6,'2026-05-01'),
      ('s1',3,'current',7,'2026-01-01'), ('s1',4,'current',1,'2026-05-01'), ('s1',5,'current',1,'2026-05-01')`);
  mocks.fetchMalUserList.mockImplementation((kind: string) =>
    Promise.resolve(
      kind === "anime"
        ? [
            remote(101, 5, "2026-04-01T00:00:00Z"),
            remote(102, 2, "2026-04-01T00:00:00Z"),
            remote(103, 3, "2026-03-01T00:00:00Z"),
          ]
        : [],
    ),
  );
});

describe("MAL sync (integration)", () => {
  it("preview reports the diff and sends nothing; apply sends only what the policy allows", async () => {
    expect(await startSync("s1", { phase: "preview" })).toEqual({ ok: true });
    expect(await startSync("s1", { phase: "preview" })).toEqual({
      ok: false,
      error: "busy",
    });
    await runSync(await lastJobId(), signal);
    expect(mocks.updateMalListStatus).not.toHaveBeenCalled();
    const view = await syncView("s1");
    expect(view.running).toBe(false);
    expect(view.preview?.counts).toEqual({
      add: 1,
      update: 1,
      conflict: 1,
      skipped: 1,
      unchanged: 1,
    });
    expect(view.preview?.examples).toEqual({
      add: ["Four"],
      update: ["Two"],
      conflict: ["Three"],
    });

    await startSync("s1", { phase: "apply", policy: "newer_wins" });
    const report = await runSync(await lastJobId(), signal);
    expect(report).toMatchObject({ phase: "apply", pushed: 2, failed: 0 });
    expect(
      mocks.updateMalListStatus.mock.calls.map((c) => c[1] as number),
    ).toEqual([104, 102]);
    expect(mocks.updateMalListStatus).toHaveBeenCalledWith(
      "anime",
      102,
      "tok",
      expect.objectContaining({
        num_watched_episodes: "6",
        status: "watching",
      }),
    );
    const synced = await db().execute<{ media_id: string }>(
      sql`SELECT media_id FROM list_entry WHERE user_id = 's1' AND mal_synced_at IS NOT NULL ORDER BY media_id`,
    );
    expect(synced.map((r) => Number(r.media_id))).toEqual([2, 4]);
    const [link] = await db().execute<{ s: string | null }>(
      sql`SELECT last_sync_at::text s FROM mal_link WHERE user_id = 's1'`,
    );
    expect(link?.s).not.toBeNull();
  });

  it("'my list wins' also overwrites conflicts; a refused title is that entry's error (partial)", async () => {
    mocks.updateMalListStatus.mockImplementation((_k: string, malId: number) =>
      malId === 103
        ? Promise.reject(new ProviderHttpError(404, "gone"))
        : Promise.resolve(),
    );
    await startSync("s1", { phase: "apply", policy: "local_wins" });
    expect(await runSync(await lastJobId(), signal)).toMatchObject({
      pushed: 2,
      failed: 1,
    });
    const [job] = await db().execute<{
      state: string;
      total: number;
      done: number;
    }>(
      sql`SELECT state, total, done FROM user_job WHERE id = ${await lastJobId()}`,
    );
    expect(job).toEqual({ state: "partial", total: 3, done: 3 });
  });

  it("an outage stops the sync with a message; what was sent stays marked", async () => {
    mocks.updateMalListStatus
      .mockResolvedValueOnce(undefined)
      .mockRejectedValue(new ProviderHttpError(503, "down"));
    await startSync("s1", { phase: "apply", policy: "newer_wins" });
    expect(await runSync(await lastJobId(), signal)).toEqual({ failed: true });
    const synced = await db().execute<{ n: number }>(
      sql`SELECT count(*)::int n FROM list_entry WHERE mal_synced_at IS NOT NULL`,
    );
    expect(synced[0]?.n).toBe(1);
  });

  it("refuses without a link", async () => {
    await db().execute(sql`DELETE FROM mal_link`);
    expect(await startSync("s1", { phase: "preview" })).toEqual({
      ok: false,
      error: "not_linked",
    });
  });
});
