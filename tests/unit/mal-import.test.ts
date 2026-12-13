import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { collapseByMedia, importDecision } from "@/server/mal/merge";
import { localToMal, malToLocal } from "@/server/mal/status-map";
import { LIST_STATUSES } from "@/server/list/rules";
import {
  fetchMalUserList,
  MAL_STATUSES,
  parseMalXml,
} from "@/server/providers/mal/user-list";
import { readFixture } from "../fixtures/providers/read";

const xml = readFileSync("tests/fixtures/providers/mal/userlist.xml", "utf8");

describe("MAL XML export", () => {
  const { entries, skipped } = parseMalXml(xml);

  it("reads anime and manga blocks, skipping a row without an ID", () => {
    expect(entries.map((e) => `${e.kind}:${String(e.malId)}`)).toEqual([
      "anime:1",
      "anime:52991",
      "anime:5",
      "manga:2",
    ]);
    expect(skipped).toBe(1);
  });

  it("maps fields losslessly where the schema allows, and drops what can't be stored", () => {
    expect(entries[0]).toEqual({
      kind: "anime",
      malId: 1,
      title: "Cowboy Bebop",
      status: "completed",
      score: 9,
      progress: 26,
      progressVolumes: 0,
      isRepeating: false,
      repeatCount: 2,
      startedAt: "2020-01-05",
      finishedAt: "2020-02-01",
      notes: "Rewatch with <friends> & family",
      updatedAt: null,
    });
    // 0 = no score; a partial or empty MAL date is not a date.
    expect(entries[1]).toMatchObject({
      status: "on_hold",
      score: null,
      startedAt: null,
      finishedAt: null,
      notes: null,
    });
    expect(entries[2]?.status).toBe("plan_to_watch");
    expect(entries[3]).toMatchObject({
      kind: "manga",
      status: "reading",
      progress: 110,
      progressVolumes: 12,
      isRepeating: true,
      repeatCount: 1,
      notes: "Guts & Casca ❤",
    });
  });

  it("refuses a file that isn't a MAL export", () => {
    expect(() => parseMalXml("<html></html>")).toThrow();
  });
});

describe("MAL list API (real fixtures, docs/plan/03)", () => {
  beforeEach(() => {
    vi.stubEnv("MAL_CLIENT_ID", "client");
    vi.stubEnv("MAL_REDIRECT_URI", "http://localhost:3000/api/mal/callback");
    vi.stubEnv("TOKEN_ENCRYPTION_KEY", Buffer.alloc(32).toString("base64"));
    vi.stubEnv("DATABASE_URL", "postgres://a:b@localhost/x");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("follows MAL's next link and normalizes both kinds", async () => {
    const page = readFixture("mal/userlist-anime.json") as {
      data: unknown[];
      paging: { next: string };
    };
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init: RequestInit) => {
        urls.push(url);
        expect(new Headers(init.headers).get("authorization")).toBe(
          "Bearer tok",
        );
        // Page 2 is the last: no next link.
        return Promise.resolve(
          Response.json(
            urls.length === 1
              ? page
              : { data: page.data.slice(0, 1), paging: {} },
          ),
        );
      }),
    );
    const entries = await fetchMalUserList("anime", { accessToken: "tok" });
    expect(urls[0]).toContain("/users/@me/animelist?nsfw=true&limit=1000");
    expect(urls[1]).toBe(page.paging.next.replaceAll("\\/", "/"));
    expect(entries).toHaveLength(6);
    expect(entries[0]).toMatchObject({
      kind: "anime",
      malId: 48,
      status: "completed",
      score: 7,
      progress: 26,
      startedAt: "2002-10-18",
      updatedAt: "2007-03-07T17:49:39+00:00",
    });
  });

  it("reads manga chapters and volumes, by public username with the client ID", async () => {
    const page = readFixture("mal/userlist-manga.json") as { data: unknown[] };
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init: RequestInit) => {
        expect(url).toContain("/users/Xinil/mangalist");
        expect(new Headers(init.headers).get("x-mal-client-id")).toBe("client");
        return Promise.resolve(Response.json({ data: page.data, paging: {} }));
      }),
    );
    const entries = await fetchMalUserList("manga", { username: "Xinil" });
    expect(entries).toHaveLength(5);
    for (const e of entries) {
      expect(e.kind).toBe("manga");
      expect(MAL_STATUSES).toContain(e.status);
    }
  });
});

describe("status map (docs/plan/03)", () => {
  it("round-trips every local status per kind and covers every MAL status", () => {
    for (const kind of ["anime", "manga"] as const)
      for (const s of LIST_STATUSES)
        expect(malToLocal(localToMal(kind, s))).toBe(s);
    expect(MAL_STATUSES.map(malToLocal)).toEqual([
      "current",
      "current",
      "completed",
      "paused",
      "dropped",
      "planning",
      "planning",
    ]);
    expect(localToMal("manga", "planning")).toBe("plan_to_read");
  });
});

describe("import merge (newer updated_at wins)", () => {
  const older = new Date("2026-01-01");
  const newer = new Date("2026-06-01");
  it("inserts missing, updates only when MAL is newer, and XML only fills", () => {
    expect(importDecision(null, null, "fill_only")).toBe("insert");
    expect(importDecision({ updatedAt: older }, newer, "newer_wins")).toBe(
      "update",
    );
    expect(importDecision({ updatedAt: newer }, older, "newer_wins")).toBe(
      "keep",
    );
    expect(importDecision({ updatedAt: newer }, newer, "newer_wins")).toBe(
      "keep",
    );
    expect(importDecision({ updatedAt: older }, newer, "fill_only")).toBe(
      "keep",
    );
    expect(importDecision({ updatedAt: older }, null, "newer_wins")).toBe(
      "keep",
    );
  });
});

describe("collapseByMedia (two AniList IDs on one MAL title)", () => {
  const row = (mediaId: number, at: string | null, tag: string) => ({
    mediaId,
    updatedAt: at === null ? null : new Date(at),
    tag,
  });

  it("keeps one row per title, the newer one; an undated row loses", () => {
    const out = collapseByMedia([
      row(7, "2026-01-01", "old"),
      row(8, null, "only"),
      row(7, "2026-03-01", "new"),
      row(9, null, "undated"),
      row(9, "2025-01-01", "dated"),
    ]);
    expect(out.map((r) => [r.mediaId, r.tag])).toEqual([
      [7, "new"],
      [8, "only"],
      [9, "dated"],
    ]);
  });
});
