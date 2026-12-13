import { verifyPassword } from "better-auth/crypto";
import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db/client";
import { mediaInput } from "@/server/admin/media/input";

vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn() }));
vi.mock("@/config", async (original) => {
  const { config } = await original<typeof import("@/config")>();
  return { config: { ...config, admin: { ...config.admin, pageSize: 2 } } };
});
const media = await import("@/server/admin/media/service");
const users = await import("@/server/admin/users/service");

const input = (fields: Record<string, unknown> = {}) =>
  mediaInput.parse({
    kind: "anime",
    titleRomaji: "Hand Made",
    synonyms: "",
    genreIds: [],
    ...fields,
  });
const audit = () =>
  db().execute<{
    action: string;
    entity_id: string;
    diff: Record<string, unknown>;
  }>(sql`SELECT action, entity_id, diff FROM audit_log ORDER BY id`);

beforeEach(async () => {
  await db().execute(
    sql`TRUNCATE media, genre, audit_log RESTART IDENTITY CASCADE`,
  );
  await db().execute(sql`DELETE FROM "user" WHERE id IN ('ad','u1','u2')`);
  await db().execute(sql`
    INSERT INTO "user" (id, display_name, email, username, role, created_at) VALUES
      ('ad','Admin','ad@users.invalid','root_admin','admin', '2026-01-01T00:00:00.000100Z'),
      ('u1','One','u1@users.invalid','user_one','user', '2026-01-02T00:00:00.000100Z'),
      ('u2','Two','u2@users.invalid','user_two','user', '2026-01-02T00:00:00.000900Z')`);
  await db().execute(
    sql`INSERT INTO genre (name, "group") VALUES ('Action','genre'), ('Drama','genre')`,
  );
});

describe("admin media (integration)", () => {
  it("creates, edits only what changed, refuses a kind change, audits each step", async () => {
    const created = await media.createMedia(
      "ad",
      input({ genreIds: ["2", "1"] }),
    );
    if (!created.ok) throw new Error(created.error);
    const [row] = await db().execute<{
      slug: string;
      genre_ids: number[];
      visibility: string;
    }>(
      sql`SELECT slug, genre_ids, visibility FROM media WHERE id = ${created.id}`,
    );
    expect(row).toEqual({
      slug: "hand-made",
      genre_ids: [1, 2],
      visibility: "public",
    });

    // Importer order of genre_ids is not a change; the title and episodes are.
    await db().execute(
      sql`UPDATE media SET genre_ids = '{2,1}' WHERE id = ${created.id}`,
    );
    const edited = await media.updateMedia(
      "ad",
      created.id,
      input({ titleRomaji: "Renamed", episodes: "12", genreIds: ["1", "2"] }),
    );
    expect(edited).toEqual({ ok: true, id: created.id });
    expect(
      await media.updateMedia(
        "ad",
        created.id,
        input({ kind: "manga", titleRomaji: "Renamed" }),
      ),
    ).toEqual({
      ok: false,
      error: "kind_changed",
    });
    expect(await media.updateMedia("ad", 999, input())).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await media.createMedia("ad", input({ genreIds: ["99"] }))).toEqual({
      ok: false,
      error: "unknown_genre",
    });

    const log = await audit();
    expect(log.map((a) => a.action)).toEqual(["create", "update"]);
    expect(log[1]?.diff).toEqual({
      titleRomaji: ["Hand Made", "Renamed"],
      episodes: [null, 12],
    });
  });

  it("refuses to delete a listed title, deletes an unlisted one", async () => {
    const a = await media.createMedia("ad", input({ titleRomaji: "Listed" }));
    const b = await media.createMedia("ad", input({ titleRomaji: "Free" }));
    if (!a.ok || !b.ok) throw new Error("create failed");
    await db().execute(
      sql`INSERT INTO list_entry (user_id, media_id, status) VALUES ('u1', ${a.id}, 'planning')`,
    );
    expect(await media.deleteMedia("ad", a.id)).toEqual({
      deleted: false,
      listed: 1,
    });
    expect(await media.deleteMedia("ad", b.id)).toEqual({ deleted: true });
    expect(await media.deleteMedia("ad", b.id)).toBeNull();
    expect((await audit()).at(-1)).toMatchObject({
      action: "delete",
      diff: { title: ["Free", null] },
    });
  });

  it("pages newest first and filters by title (wildcards literal), #id, kind and status", async () => {
    for (const t of ["Alpha", "Beta 100%", "Gamma"])
      await media.createMedia(
        "ad",
        input({ titleRomaji: t, status: "releasing" }),
      );
    await media.createMedia(
      "ad",
      input({ kind: "manga", titleRomaji: "Delta" }),
    );
    const first = await media.mediaTable({});
    expect(first.rows.map((r) => r.titleRomaji)).toEqual(["Delta", "Gamma"]);
    const second = await media.mediaTable({ before: first.next });
    expect(second.rows.map((r) => r.titleRomaji)).toEqual([
      "Beta 100%",
      "Alpha",
    ]);
    expect((await media.mediaTable({ q: "0%" })).rows.map((r) => r.id)).toEqual(
      [2],
    );
    expect((await media.mediaTable({ q: "%" })).rows.map((r) => r.id)).toEqual([
      2,
    ]);
    expect((await media.mediaTable({ q: "3" })).rows.map((r) => r.id)).toEqual([
      3,
    ]);
    expect(
      (await media.mediaTable({ kind: "manga" })).rows.map((r) => r.id),
    ).toEqual([4]);
    expect(
      (await media.mediaTable({ status: "none" })).rows.map((r) => r.id),
    ).toEqual([4]);
  });
});

describe("admin users (integration)", () => {
  it("disables (ending sessions) and enables, never the admin's own account", async () => {
    await db().execute(
      sql`INSERT INTO session (id, expires_at, token, user_id) VALUES ('s1', now() + interval '1 day', 't1', 'u1')`,
    );
    expect(await users.disableUser("ad", "ad")).toEqual({
      ok: false,
      error: "self",
    });
    expect(await users.disableUser("ad", "nobody")).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await users.disableUser("ad", "u1")).toEqual({ ok: true });
    const [state] = await db().execute<{
      disabled: boolean;
      sessions: number;
    }>(sql`
      SELECT disabled_at IS NOT NULL AS disabled, (SELECT count(*)::int FROM session WHERE user_id = 'u1') AS sessions
      FROM "user" WHERE id = 'u1'`);
    expect(state).toEqual({ disabled: true, sessions: 0 });
    expect(await users.enableUser("ad", "u1")).toEqual({ ok: true });
    expect((await audit()).map((a) => a.action)).toEqual(["disable", "enable"]);
  });

  it("resets a password to a one-time value that verifies, and never logs it", async () => {
    expect(await users.resetPassword("ad", "u1")).toEqual({
      ok: false,
      error: "no_password_login",
    });
    await db().execute(
      sql`INSERT INTO account (id, account_id, provider_id, user_id, password) VALUES ('a1','u1','credential','u1','old')`,
    );
    const reset = await users.resetPassword("ad", "u1");
    if (!reset.ok || !reset.password) throw new Error("no password");
    expect(reset.password.length).toBeGreaterThanOrEqual(10);
    const [acct] = await db().execute<{ password: string }>(
      sql`SELECT password FROM account WHERE id = 'a1'`,
    );
    expect(
      await verifyPassword({
        hash: acct?.password ?? "",
        password: reset.password,
      }),
    ).toBe(true);
    const log = await audit();
    expect(log).toEqual([
      { action: "reset_password", entity_id: "u1", diff: {} },
    ]);
    expect(JSON.stringify(log)).not.toContain(reset.password);
  });

  it("resets the recommendation cooldown and records which sections were cooling", async () => {
    await db().execute(sql`
      INSERT INTO rec_cooldown (user_id, section, next_available_at) VALUES
        ('u1','new_anime', now() + interval '1 hour'), ('u1','new_manga', now() - interval '1 hour')`);
    expect(await users.resetCooldown("ad", "u1")).toEqual({ ok: true });
    const [left] = await db().execute<{ n: number }>(
      sql`SELECT count(*)::int AS n FROM rec_cooldown WHERE user_id = 'u1'`,
    );
    expect(left?.n).toBe(0);
    expect((await audit())[0]?.diff).toEqual({ cooling: [["new_anime"], []] });
  });

  it("pages users newest first; a same-millisecond pair is neither skipped nor repeated", async () => {
    const seen: string[] = [];
    let after: Awaited<ReturnType<typeof users.usersTable>>["next"];
    do {
      const page = await users.usersTable({ q: undefined, after });
      seen.push(
        ...page.rows
          .map((r) => r.id)
          .filter((id) => ["ad", "u1", "u2"].includes(id)),
      );
      after = page.next;
    } while (after);
    expect(seen).toEqual(["u2", "u1", "ad"]);
    expect(
      (await users.usersTable({ q: "user_" })).rows.map((r) => r.username),
    ).toEqual(["user_two", "user_one"]);
  });
});
