import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db/client";

vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn() }));
const sent: string[] = [];
vi.mock("@/server/jobs/queue", () => ({
  sendCatalogJob: vi.fn((name: string) => {
    sent.push(name);
    return Promise.resolve(true);
  }),
}));
const tools = await import("@/server/admin/tools/service");

const one = async <T extends Record<string, unknown>>(
  query: ReturnType<typeof sql>,
) => (await db().execute<T>(query))[0];

beforeEach(async () => {
  sent.length = 0;
  await db().execute(
    sql`TRUNCATE media, genre, audit_log, import_run RESTART IDENTITY CASCADE`,
  );
  await db().execute(sql`DELETE FROM "user" WHERE id IN ('ad','u1','u2')`);
  await db().execute(sql`
    INSERT INTO "user" (id, display_name, email, username, role) VALUES
      ('ad','Admin','ad@users.invalid','root_admin','admin'),
      ('u1','One','u1@users.invalid','user_one','user'),
      ('u2','Two','u2@users.invalid','user_two','user')`);
  await db().execute(sql`
    INSERT INTO media (kind, title_romaji, visibility, owner_id) VALUES
      ('anime','Keeper','public',NULL),
      ('anime','Loser','public',NULL),
      ('anime','Mine','private','u1'),
      ('manga','Other kind','public',NULL)`);
  await db().execute(sql`
    INSERT INTO media_external_id (provider, kind, external_id, media_id) VALUES
      ('anilist','anime',10,1), ('mal','anime',20,2)`);
  await db().execute(sql`
    INSERT INTO list_entry (user_id, media_id, status) VALUES
      ('u1',1,'completed'), ('u1',2,'current'), ('u2',2,'planning')`);
});

describe("admin tools (integration)", () => {
  it("merges: lists move, a user with both keeps the keeper's entry, IDs follow, loser is deleted, audited", async () => {
    const result = await tools.mergeDuplicates("ad", 1, [2]);
    expect(result).toEqual({ ok: true, moved: 1, dropped: 1 });
    expect(
      await db().execute(sql`SELECT 1 FROM media WHERE id = 2`),
    ).toHaveLength(0);
    const entries = await db().execute<{
      user_id: string;
      media_id: number;
      status: string;
    }>(
      sql`SELECT user_id, media_id::int, status FROM list_entry ORDER BY user_id`,
    );
    expect([...entries]).toEqual([
      { user_id: "u1", media_id: 1, status: "completed" },
      { user_id: "u2", media_id: 1, status: "planning" },
    ]);
    const ids = await db().execute<{ external_id: number }>(
      sql`SELECT external_id FROM media_external_id WHERE media_id = 1 ORDER BY external_id`,
    );
    expect(ids.map((r) => r.external_id)).toEqual([10, 20]);
    expect(
      await one<{ action: string; entity_id: string }>(
        sql`SELECT action, entity_id FROM audit_log`,
      ),
    ).toEqual({
      action: "merge",
      entity_id: "1",
    });
  });

  it("refuses a merge across kinds or into a private title, and changes nothing", async () => {
    expect(await tools.mergeDuplicates("ad", 1, [4])).toEqual({
      ok: false,
      error: "kind_mismatch",
    });
    expect(await tools.mergeDuplicates("ad", 3, [2])).toEqual({
      ok: false,
      error: "keep_private",
    });
    expect(await tools.mergeDuplicates("ad", 1, [99])).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await db().execute(sql`SELECT 1 FROM media`)).toHaveLength(4);
  });

  it("lists open conflicts only while both titles still exist", async () => {
    await db().execute(sql`INSERT INTO import_run (provider, kind, notes)
      VALUES ('anilist','catalog_seed','{"conflicts":[{"provider":"mal","kind":"anime","externalId":20,"mediaIds":[2,1]},{"provider":"mal","kind":"anime","externalId":21,"mediaIds":[1,77]}]}')`);
    const groups = await tools.duplicateGroups();
    expect(groups.map((g) => g.cards.map((c) => c.id))).toEqual([[1, 2]]);
    expect(groups[0]?.keepId).toBeNull();
    await tools.mergeDuplicates("ad", 1, [2]);
    expect(await tools.duplicateGroups()).toEqual([]);
  });

  it("an AniList split suggests the MAL title as keeper", async () => {
    await db().execute(sql`INSERT INTO import_run (provider, kind, notes)
      VALUES ('anilist','catalog_refresh','{"conflicts":[{"provider":"anilist","kind":"anime","externalId":210482,"mediaIds":[2,1],"keepId":2}]}')`);
    const [group] = await tools.duplicateGroups();
    expect(group?.cards.map((c) => c.id)).toEqual([1, 2]);
    expect(group?.keepId).toBe(2);
  });

  it("scans the last runs, not the last entries: a split stays listed under many repeated conflicts", async () => {
    await db().execute(sql`INSERT INTO import_run (provider, kind, notes)
      VALUES ('anilist','catalog_refresh','{"conflicts":[{"provider":"anilist","kind":"anime","externalId":210482,"mediaIds":[2,1],"keepId":2}]}')`);
    const many = JSON.stringify({
      conflicts: Array.from({ length: 250 }, (_, i) => ({
        provider: "mal",
        kind: "anime",
        externalId: 1000 + i,
        mediaIds: [1, 77],
      })),
    });
    await db().execute(sql`INSERT INTO import_run (provider, kind, notes)
      VALUES ('anilist','catalog_refresh',${many}::jsonb)`);
    expect((await tools.duplicateGroups()).map((g) => g.keepId)).toEqual([2]);
  });

  it("drops a MAL mismatch once the title's MAL record later passed the check", async () => {
    await db()
      .execute(sql`INSERT INTO media_external_id (provider, kind, external_id, media_id, source_hash)
      VALUES ('mal','anime',61469,1,NULL), ('mal','anime',61470,2,'now-owner')`);
    await db().execute(sql`INSERT INTO import_run (provider, kind, notes)
      VALUES ('mal','catalog_refresh','{"conflicts":[],"malMismatches":[{"malId":61469,"mediaId":1},{"malId":61470,"mediaId":2}]}')`);
    expect((await tools.malMismatchCards()).map((c) => c.id)).toEqual([1]);
  });

  it("lists MAL mismatches once per title, while the title exists", async () => {
    await db()
      .execute(sql`INSERT INTO media_external_id (provider, kind, external_id, media_id)
      VALUES ('mal','anime',61469,1)`);
    for (let i = 0; i < 2; i++)
      await db().execute(sql`INSERT INTO import_run (provider, kind, notes)
        VALUES ('mal','catalog_refresh','{"conflicts":[],"malMismatches":[{"malId":61469,"mediaId":1},{"malId":5,"mediaId":77}]}')`);
    const cards = await tools.malMismatchCards();
    expect(cards.map((c) => [c.id, c.malId])).toEqual([[1, 61469]]);
  });

  it("promotes a custom title and keeps the owner's list entry", async () => {
    await db().execute(
      sql`INSERT INTO list_entry (user_id, media_id, status) VALUES ('u1',3,'planning')`,
    );
    expect((await tools.customEntries()).rows.map((r) => r.id)).toEqual([3]);
    expect(await tools.promoteCustom("ad", 3)).toBe(true);
    expect(await tools.promoteCustom("ad", 3)).toBe(false);
    expect(
      await one<{ visibility: string; owner_id: string | null }>(
        sql`SELECT visibility, owner_id FROM media WHERE id = 3`,
      ),
    ).toEqual({
      visibility: "public",
      owner_id: null,
    });
    expect(
      await db().execute(sql`SELECT 1 FROM list_entry WHERE media_id = 3`),
    ).toHaveLength(1);
  });

  it("links a custom title to a catalog one through the merge", async () => {
    await db().execute(
      sql`INSERT INTO list_entry (user_id, media_id, status) VALUES ('u1',3,'planning')`,
    );
    await db().execute(sql`DELETE FROM list_entry WHERE media_id = 1`);
    expect(await tools.mergeDuplicates("ad", 1, [3])).toEqual({
      ok: true,
      moved: 1,
      dropped: 0,
    });
    expect(
      await db().execute(
        sql`SELECT 1 FROM list_entry WHERE media_id = 1 AND user_id = 'u1'`,
      ),
    ).toHaveLength(1);
  });

  it("bulk import: preview writes nothing; one bad row blocks the commit; a good file adds all rows", async () => {
    const good = JSON.stringify([
      { kind: "anime", titleRomaji: "Bulk One" },
      { kind: "manga", titleRomaji: "Bulk Two", chapters: 12 },
    ]);
    const preview = await tools.bulkImport("ad", good, false);
    expect(preview).toMatchObject({ ok: true, rows: 2, errors: [] });
    expect(
      await db().execute(
        sql`SELECT 1 FROM media WHERE title_romaji LIKE 'Bulk%'`,
      ),
    ).toHaveLength(0);

    const bad = JSON.stringify([
      { kind: "anime", titleRomaji: "Bulk Fine" },
      { kind: "anime", titleRomaji: "keeper" },
      { kind: "anime", titleRomaji: "Bulk Fine" },
    ]);
    const blocked = await tools.bulkImport("ad", bad, true);
    expect(blocked).toMatchObject({ ok: true });
    if (!blocked.ok) throw new Error(blocked.message);
    expect(blocked.errors.map((e) => e.row)).toEqual([2, 3]);
    expect(blocked.created).toBeUndefined();
    expect(
      await db().execute(
        sql`SELECT 1 FROM media WHERE title_romaji LIKE 'Bulk%'`,
      ),
    ).toHaveLength(0);

    const done = await tools.bulkImport("ad", good, true);
    expect(done).toMatchObject({ ok: true, created: 2 });
    expect(
      await db().execute(sql`SELECT 1 FROM audit_log WHERE action = 'create'`),
    ).toHaveLength(2);
  });

  it("jobs: only listed names run, importers wait for prod, bayes queues and is audited", async () => {
    expect(await tools.runAdminJob("ad", "drop_everything")).toEqual({
      ok: false,
      error: "unknown",
    });
    expect(await tools.runAdminJob("ad", "catalog_seed_anilist")).toEqual({
      ok: false,
      error: "dev",
    });
    expect(await tools.runAdminJob("ad", "recompute_bayes")).toEqual({
      ok: true,
      queued: true,
    });
    expect(sent).toEqual(["recompute_bayes"]);
    expect(
      await one<{ action: string; entity_id: string }>(
        sql`SELECT action, entity_id FROM audit_log`,
      ),
    ).toEqual({
      action: "run",
      entity_id: "recompute_bayes",
    });
  });
});
