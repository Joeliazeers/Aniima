import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db/client";
import { insertOwner } from "./owner";

vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn() }));

const { searchCatalog } = await import("@/server/catalog/browse-service");

beforeAll(async () => {
  const d = db();
  await d.execute(
    sql`TRUNCATE media, genre, import_run RESTART IDENTITY CASCADE`,
  );
  await insertOwner();
  const rows = [
    ...Array.from(
      { length: 10 },
      (_, i) =>
        `('anime','tv','Love Anime ${String(i)}',${String(100 - i)},false,'public',NULL)`,
    ),
    `('manga','manga','Love Manga',50,false,'public',NULL)`,
    `('anime','tv','Love Lewd',500,true,'public',NULL)`,
    `('anime','tv','Love Private',500,false,'private','u1')`,
    `('manga','manga','Berserk',70,false,'public',NULL)`,
  ];
  await d.execute(
    sql.raw(
      `INSERT INTO media (kind, format, title_romaji, popularity, is_nsfw, visibility, owner_id) VALUES ${rows.join(",")}`,
    ),
  );
});

describe("searchCatalog", () => {
  it("returns at most config.search.maxResults per kind, anime first, no nsfw or private", async () => {
    const hits = await searchCatalog("love", { includeNsfw: false });
    expect(hits.filter((h) => h.kind === "anime")).toHaveLength(8);
    expect(
      hits.filter((h) => h.kind === "manga").map((h) => h.titleRomaji),
    ).toEqual(["Love Manga"]);
    expect(hits.map((h) => h.kind)).toEqual(
      [...hits.map((h) => h.kind)].sort(),
    );
    expect(hits.some((h) => /Lewd|Private/.test(h.titleRomaji))).toBe(false);
  });

  it("falls back to typo matches", async () => {
    const hits = await searchCatalog("berserc", { includeNsfw: false });
    expect(hits.map((h) => h.titleRomaji)).toEqual(["Berserk"]);
  });

  it("answers an empty or punctuation-only query with nothing", async () => {
    expect(await searchCatalog("   ", { includeNsfw: false })).toEqual([]);
    expect(await searchCatalog("!!", { includeNsfw: false })).toEqual([]);
  });
});
