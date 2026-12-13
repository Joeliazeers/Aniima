import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db/client";
import { auditPage, insertAudit } from "@/server/admin/repo";

// The dashboard also reads pg-boss, which the test database doesn't have.
vi.mock("@/server/jobs/queue", () => ({
  USER_QUEUES: ["mal_import", "mal_sync"],
  queueDepths: () => Promise.resolve([]),
}));
vi.mock("@/server/admin/repo", async (original) => ({
  ...(await original<typeof import("@/server/admin/repo")>()),
  failedJobs: () => Promise.resolve([]),
}));
vi.mock("@/config", async (original) => {
  const { config } = await original<typeof import("@/config")>();
  return { config: { ...config, admin: { ...config.admin, pageSize: 2 } } };
});
const { auditLogPage } = await import("@/server/admin/service");

beforeEach(async () => {
  await db().execute(sql`TRUNCATE media, audit_log RESTART IDENTITY CASCADE`);
  await db().execute(sql`DELETE FROM "user" WHERE id IN ('a1','u1')`);
  await db().execute(sql`
    INSERT INTO "user" (id, display_name, email, username, role) VALUES
      ('a1','Admin','a1@users.invalid','boss','admin'),
      ('u1','User','u1@users.invalid','someone','user')`);
  await db().execute(sql`
    INSERT INTO media (kind, format, title_romaji, status, visibility, owner_id) VALUES
      ('anime','tv','Kept','releasing','public',NULL),
      ('anime','tv','Gone','finished','public',NULL),
      ('anime','tv','Upcoming',NULL,'public',NULL),
      ('manga','manga','Mine','finished','private','u1')`);
});

describe("audit log (integration)", () => {
  it("pages newest first by id, filters by entity, and labels rows that still exist", async () => {
    await insertAudit({
      actorId: "a1",
      action: "update",
      entity: "media",
      entityId: "1",
      diff: { title_romaji: ["Old", "Kept"] },
    });
    await insertAudit({
      actorId: "a1",
      action: "disable",
      entity: "user",
      entityId: "u1",
    });
    await insertAudit({
      actorId: "a1",
      action: "retry",
      entity: "job",
      entityId: "catalog_seasonal/0199a5d2-6f3c-7cc2-9a52-5b1a2c3d4e5f",
    });
    await insertAudit({
      actorId: "a1",
      action: "delete",
      entity: "media",
      entityId: "99",
    });

    const first = await auditLogPage({});
    expect(first.rows.map((r) => [r.id, r.action, r.label])).toEqual([
      [4, "delete", null],
      [3, "retry", null],
    ]);
    expect(first.next).toBe(3);
    const second = await auditLogPage({ before: first.next });
    expect(second.rows.map((r) => [r.id, r.actor, r.label])).toEqual([
      [2, "boss", "@someone"],
      [1, "boss", "Kept"],
    ]);
    expect(second.next).toBeUndefined();
    expect(second.rows[1]?.diff).toEqual({ title_romaji: ["Old", "Kept"] });
    expect(second.rows[1]?.at).toBeInstanceOf(Date);

    const media = await auditPage({ entity: "media" });
    expect(media.map((r) => r.id)).toEqual([4, 1]);
  });

  it("keeps entries when the actor is deleted", async () => {
    await insertAudit({
      actorId: "u1",
      action: "update",
      entity: "media",
      entityId: "1",
    });
    await db().execute(sql`DELETE FROM "user" WHERE id = 'u1'`);
    const [row] = await auditPage({});
    expect(row).toMatchObject({ actor: null, label: "Kept" });
  });
});

describe("catalog counts (integration)", () => {
  it("are public titles per kind and release status (nulls included), custom entries apart", async () => {
    const { dashboard } = await import("@/server/admin/service");
    const { counts } = await dashboard();
    expect(counts).toEqual([
      {
        kind: "anime",
        perStatus: { releasing: 1, finished: 1, none: 1 },
        custom: 0,
      },
      { kind: "manga", perStatus: { finished: 0 }, custom: 1 },
    ]);
  });
});
