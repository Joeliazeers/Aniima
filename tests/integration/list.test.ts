import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { LIST_SORTS, type ListQuery } from "@/server/list/list-query";
import { findExportRows, findListPage } from "@/server/list/repo";
import {
  addCustomEntry,
  changeEntry,
  getEntry,
  listStatesFor,
  removeEntry,
  restoreEntry,
} from "@/server/list/service";

const publicId = 1;
const privateId = 2;

beforeEach(async () => {
  const d = db();
  await d.execute(sql`TRUNCATE media RESTART IDENTITY CASCADE`);
  await d.execute(sql`DELETE FROM "user" WHERE id IN ('u1', 'u2')`);
  await d.execute(
    sql`INSERT INTO "user" (id, display_name, email, username) VALUES
      ('u1','u1','u1@users.invalid','u1'), ('u2','u2','u2@users.invalid','u2')`,
  );
  const rows = await d.execute<{ id: string }>(sql`
    INSERT INTO media (kind, format, title_romaji, status, episodes, visibility, owner_id) VALUES
      ('anime','tv','Twelve','finished',12,'public',NULL),
      ('anime','tv','Mine','finished',NULL,'private','u1')
    RETURNING id`);
  // RESTART IDENTITY: the two rows are 1 and 2.
  expect(rows.map((r) => Number(r.id))).toEqual([1, 2]);
});

describe("list export (integration)", () => {
  it("returns only the user's rows, with the MAL id when the title has one", async () => {
    await db().execute(
      sql`INSERT INTO media_external_id (provider, kind, external_id, media_id) VALUES ('mal','anime',77,${publicId})`,
    );
    await changeEntry("u1", publicId, { type: "status", status: "planning" });
    await changeEntry("u2", publicId, { type: "status", status: "dropped" });
    expect(await findExportRows("u1")).toMatchObject([
      { title: "Twelve", malId: 77, status: "planning" },
    ]);
  });
});

describe("list service (integration)", () => {
  it("add → +1 to the total → auto-complete → undo restores the row", async () => {
    await changeEntry("u1", publicId, { type: "status", status: "current" });
    await changeEntry("u1", publicId, { type: "progress", progress: 11 });
    const last = await changeEntry("u1", publicId, {
      type: "progress",
      progress: 12,
    });
    expect(last).toMatchObject({ ok: true, autoCompleted: true });
    expect(await getEntry("u1", publicId)).toMatchObject({
      status: "completed",
      progress: 12,
    });

    if (!last.ok) throw new Error("unreachable");
    expect(await restoreEntry("u1", publicId, last.previous)).toEqual({
      ok: true,
    });
    expect(await getEntry("u1", publicId)).toMatchObject({
      status: "current",
      progress: 11,
      finishedAt: null,
    });
  });

  it("undo of the first add removes the entry", async () => {
    const added = await changeEntry("u1", publicId, {
      type: "status",
      status: "planning",
    });
    if (!added.ok) throw new Error("add failed");
    await restoreEntry("u1", publicId, added.previous);
    expect(await getEntry("u1", publicId)).toBeNull();
  });

  it("remove returns the old entry, and restoring it brings it back", async () => {
    await changeEntry("u1", publicId, { type: "status", status: "paused" });
    const removed = await removeEntry("u1", publicId);
    expect(removed?.status).toBe("paused");
    expect(await getEntry("u1", publicId)).toBeNull();
    await restoreEntry("u1", publicId, removed);
    expect((await getEntry("u1", publicId))?.status).toBe("paused");
  });

  it("another user's custom entry is not found; your own is", async () => {
    expect(
      await changeEntry("u2", privateId, { type: "status", status: "current" }),
    ).toEqual({ ok: false, error: "not_found" });
    expect(
      (
        await changeEntry("u1", privateId, {
          type: "status",
          status: "completed",
          totalOverride: 3,
        })
      ).ok,
    ).toBe(true);
  });

  it("a restore past the total is refused", async () => {
    await changeEntry("u1", publicId, { type: "status", status: "current" });
    const entry = await getEntry("u1", publicId);
    if (!entry) throw new Error("no entry");
    expect(
      await restoreEntry("u1", publicId, { ...entry, progress: 13 }),
    ).toEqual({ ok: false, error: "progress_over_total" });
  });

  it("deleting a user removes their entries and custom media; a listed public title can't be deleted", async () => {
    await changeEntry("u1", privateId, { type: "status", status: "current" });
    await changeEntry("u1", publicId, { type: "status", status: "current" });
    await expect(
      db().execute(sql`DELETE FROM media WHERE id = ${publicId}`),
    ).rejects.toThrow();
    await db().execute(sql`DELETE FROM "user" WHERE id = 'u1'`);
    const left = await db().execute<{ n: number }>(
      sql`SELECT count(*)::int AS n FROM list_entry`,
    );
    expect(left[0]?.n).toBe(0);
  });

  it("listStatesFor: totals for every visible card, the entry only where listed, nothing for a guest", async () => {
    await changeEntry("u1", publicId, { type: "status", status: "current" });
    const u1 = await listStatesFor("u1", [publicId, privateId]);
    expect(u1.get(publicId)).toMatchObject({
      media: { kind: "anime", status: "finished", total: 12, volumes: null },
      entry: { status: "current", progress: 0 },
    });
    expect(u1.get(privateId)?.entry).toBeNull();
    const u2 = await listStatesFor("u2", [publicId, privateId]);
    expect(u2.get(publicId)?.entry).toBeNull();
    expect(u2.has(privateId)).toBe(false);
    expect((await listStatesFor(undefined, [publicId])).size).toBe(0);
  });

  it("keyset pages cover every entry exactly once, in order, for every sort, even when keys tie", async () => {
    await db().execute(sql`
      INSERT INTO media (kind, format, title_romaji, status, episodes, visibility)
      SELECT 'anime', 'tv', 'Title ' || chr(64 + (g % 3)), 'finished', 12, 'public'
      FROM generate_series(1, 9) g`);
    const ids = await db().execute<{ id: string }>(
      sql`SELECT id FROM media WHERE visibility = 'public' ORDER BY id`,
    );
    for (const { id } of ids)
      await changeEntry("u1", Number(id), {
        type: "status",
        status: "current",
      });
    // Ties on most keys: same update time, progress and start date; scores repeat or are missing.
    await db().execute(sql`UPDATE list_entry SET updated_at = '2026-01-01'`);
    await db().execute(
      sql`UPDATE list_entry SET score = CASE WHEN id % 3 = 0 THEN NULL ELSE id % 3 + 5 END`,
    );
    for (const [sort, reverse] of LIST_SORTS.flatMap(
      (s) =>
        [
          [s, false],
          [s, true],
        ] as const,
    )) {
      const query: ListQuery = {
        kind: "anime",
        status: "all",
        sort,
        reverse,
        q: "",
      };
      const seen: number[] = [];
      let after = null;
      do {
        const page = await findListPage("u1", query, after, 4);
        seen.push(...page.rows.map((r) => r.card.id));
        after = page.next;
      } while (after);
      expect(new Set(seen).size, `${sort} ${String(reverse)}`).toBe(ids.length);
      expect(seen.length, `${sort} ${String(reverse)}`).toBe(ids.length);
    }
    // Score sort: highest first with unscored last; reversed, the exact opposite.
    const byScore = async (reverse: boolean) =>
      (
        await findListPage(
          "u1",
          { kind: "anime", status: "all", sort: "score", reverse, q: "" },
          null,
          100,
        )
      ).rows.map((r) => r.entry.score ?? 0);
    const high = await byScore(false);
    expect(high).toEqual([...high].sort((a, b) => b - a));
    expect(await byScore(true)).toEqual([...high].reverse());
  });

  it("the title filter matches romaji or English, case-insensitively, and treats % literally", async () => {
    await changeEntry("u1", publicId, { type: "status", status: "current" });
    const page = (q: string) =>
      findListPage(
        "u1",
        { kind: "anime", status: "all", sort: "title", reverse: false, q },
        null,
        10,
      );
    expect((await page("twel")).rows).toHaveLength(1);
    expect((await page("%")).rows).toHaveLength(0);
  });

  it("a custom title is a private media row owned by its creator, under the same rules", async () => {
    const base = {
      kind: "manga",
      format: "manhwa",
      title: "Night Shift Diaries",
      total: null,
    } as const;
    expect(
      await addCustomEntry("u1", { ...base, status: "completed" }),
    ).toEqual({
      ok: false,
      error: "needs_total",
    });
    const added = await addCustomEntry("u1", { ...base, status: "current" });
    if (!added.ok) throw new Error("custom add failed");
    const [row] = await db().execute<{
      visibility: string;
      owner_id: string;
      chapters: number | null;
      slug: string;
    }>(
      sql`SELECT visibility, owner_id, chapters, slug FROM media WHERE id = ${added.mediaId}`,
    );
    expect(row).toEqual({
      visibility: "private",
      owner_id: "u1",
      chapters: null,
      slug: "night-shift-diaries",
    });
    const entry = await getEntry("u1", added.mediaId);
    expect(entry?.status).toBe("current");
    expect(entry?.startedAt).not.toBeNull();
    expect((await listStatesFor("u2", [added.mediaId])).size).toBe(0);
    const page = await findListPage(
      "u1",
      {
        kind: "manga",
        status: "all",
        sort: "title",
        reverse: false,
        q: "night",
      },
      null,
      10,
    );
    expect(page.rows[0]?.card).toMatchObject({
      visibility: "private",
      titleRomaji: "Night Shift Diaries",
    });
  });
});
