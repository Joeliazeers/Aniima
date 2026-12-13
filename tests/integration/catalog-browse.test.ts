import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { CursorPosition } from "@/server/catalog/browse-params";
import type { Sort } from "@/server/catalog/browse-query";
import {
  browseMedia,
  searchTop,
  type BrowseQuery,
} from "@/server/catalog/repo";
import { db } from "@/server/db/client";
import { insertOwner } from "./owner";

const base: BrowseQuery = {
  kind: "anime",
  q: "",
  formats: [],
  genreIds: [],
  statuses: [],
  sort: "popularity",
  includeNsfw: false,
  limit: 48,
};
const titles = async (over: Partial<BrowseQuery> = {}) =>
  (await browseMedia({ ...base, ...over })).items.map((i) => i.titleRomaji);

/** Every page of a query, following `next` until it ends. */
async function allPages(sort: Sort, limit: number) {
  const pages: string[][] = [];
  let after: CursorPosition | undefined;
  for (;;) {
    const page = await browseMedia({ ...base, sort, limit, after });
    pages.push(page.items.map((i) => i.titleRomaji));
    if (!page.next) return pages;
    after = page.next;
  }
}

let action: number, romance: number;

beforeAll(async () => {
  const d = db();
  await d.execute(
    sql`TRUNCATE media, genre, import_run RESTART IDENTITY CASCADE`,
  );
  await insertOwner();
  await d.execute(
    sql`INSERT INTO genre (name, "group") VALUES ('Action','genre'), ('Romance','genre')`,
  );
  [action, romance] = [1, 2];
  // Ties on popularity, score and start_date on purpose: the keyset must break them by id.
  await d.execute(sql`
    INSERT INTO media (kind, format, title_romaji, title_english, status, season, season_year,
                       start_date, start_year, genre_ids, score_mal, popularity, is_nsfw, visibility) VALUES
      ('anime','tv','Attack on Titan','Attack on Titan','finished','spring',2013,'2013-04-07',2013,'{1}',8.5,900,false,'public'),
      ('anime','tv','Love Live','Love Live!','finished','winter',2013,'2013-01-06',2013,'{2}',8.5,500,false,'public'),
      ('anime','movie','Love Story','Love Story','finished','winter',2020,'2020-01-06',2020,'{1,2}',7,500,false,'public'),
      ('anime','ova','Pokémon Origins','Pokemon Origins','releasing','fall',2020,'2020-01-06',2020,'{1}',7,500,false,'public'),
      ('anime','tv','Future Show','Future Show','not_yet_released','winter',2099,'2099-01-01',2099,'{}',NULL,10,false,'public'),
      ('anime','tv','No Date','No Date','finished',NULL,NULL,NULL,NULL,'{}',6,5,false,'public'),
      ('anime','tv','Lewd Show','Lewd Show','finished','winter',2020,'2020-02-01',2020,'{}',9,800,true,'public'),
      ('anime','tv','Hidden Custom','Hidden Custom','finished',NULL,NULL,NULL,NULL,'{}',9,9999,false,'public'),
      ('manga','manga','Berserk','Berserk','hiatus',NULL,NULL,'1989-08-25',1989,'{1}',9.4,700,false,'public'),
      ('manga','manhwa','Solo Leveling','Solo Leveling','finished',NULL,NULL,'2018-03-04',2018,'{1}',8.6,600,false,'public')`);
  await d.execute(sql`
    UPDATE media SET visibility = 'private', owner_id = 'u1' WHERE title_romaji = 'Hidden Custom';
    UPDATE media SET score_bayes = score_display WHERE score_display IS NOT NULL AND title_romaji <> 'No Date'`);
});

describe("browseMedia", () => {
  it("lists one kind by popularity, hides nsfw and private rows, ties by id desc", async () => {
    expect(await titles()).toEqual([
      "Attack on Titan",
      "Pokémon Origins",
      "Love Story",
      "Love Live",
      "Future Show",
      "No Date",
    ]);
    expect(await titles({ kind: "manga" })).toEqual([
      "Berserk",
      "Solo Leveling",
    ]);
  });

  it("shows nsfw rows when the caller opts in", async () => {
    expect(await titles({ includeNsfw: true })).toContain("Lewd Show");
  });

  it.each(["popularity", "score", "newest"] as const)(
    "keyset pages by %s never repeat or skip a row",
    async (sort) => {
      const whole = (await allPages(sort, 100)).flat();
      const paged = await allPages(sort, 2);
      expect(paged.flat()).toEqual(whole);
      expect(new Set(whole).size).toBe(whole.length);
      expect(paged.length).toBeGreaterThan(1);
    },
  );

  it("sort score needs a bayes score; newest needs a past start date", async () => {
    expect(await titles({ sort: "score" })).toEqual([
      "Love Live",
      "Attack on Titan",
      "Pokémon Origins",
      "Love Story",
    ]);
    const newest = await titles({ sort: "newest" });
    expect(newest).not.toContain("Future Show");
    expect(newest).not.toContain("No Date");
    expect(newest[newest.length - 1]).toBe("Love Live");
  });

  it("filters by format, status, genre (AND), year, season+year and min score", async () => {
    expect(await titles({ formats: ["movie", "ova"] })).toEqual([
      "Pokémon Origins",
      "Love Story",
    ]);
    expect(await titles({ statuses: ["releasing"] })).toEqual([
      "Pokémon Origins",
    ]);
    expect(await titles({ genreIds: [action] })).toEqual([
      "Attack on Titan",
      "Pokémon Origins",
      "Love Story",
    ]);
    expect(await titles({ genreIds: [action, romance] })).toEqual([
      "Love Story",
    ]);
    expect(await titles({ year: 2013 })).toEqual([
      "Attack on Titan",
      "Love Live",
    ]);
    expect(await titles({ year: 2013, season: "winter" })).toEqual([
      "Love Live",
    ]);
    expect(await titles({ score: 8 })).toEqual([
      "Attack on Titan",
      "Love Live",
    ]);
    expect(await titles({ kind: "manga", year: 1989 })).toEqual(["Berserk"]);
    expect(await titles({ kind: "manga", formats: ["manhwa"] })).toEqual([
      "Solo Leveling",
    ]);
  });

  it("tier 0: prefix full-text, accent-insensitive, every word must match", async () => {
    expect(await titles({ q: "att" })).toEqual(["Attack on Titan"]);
    expect(await titles({ q: "pokemon" })).toEqual(["Pokémon Origins"]);
    expect(await titles({ q: "love" })).toEqual(["Love Story", "Love Live"]);
    expect(await titles({ q: "love story" })).toEqual(["Love Story"]);
    expect(await titles({ q: "love", sort: "newest" })).toEqual([
      "Love Story",
      "Love Live",
    ]);
    const page = await browseMedia({ ...base, q: "love" });
    expect(page.fuzzy).toBe(false);
  });

  it("tier 1: typo fallback only when tier 0 is empty, one page, no cursor", async () => {
    const typo = await browseMedia({ ...base, q: "attack on titn" });
    expect(typo.items.map((i) => i.titleRomaji)).toEqual(["Attack on Titan"]);
    expect(typo.fuzzy).toBe(true);
    expect(typo.next).toBeNull();
    // "attack" hits tier 0, so fuzzy neighbours are never mixed in.
    expect((await browseMedia({ ...base, q: "attack" })).fuzzy).toBe(false);
    // Punctuation-only input has no tokens: nothing, not an error.
    expect((await browseMedia({ ...base, q: "!!!" })).items).toEqual([]);
    expect((await browseMedia({ ...base, q: "zzzzzzzz" })).items).toEqual([]);
  });

  it("tier 1 respects the other filters and nsfw", async () => {
    expect(
      (await browseMedia({ ...base, q: "attack on titn", kind: "manga" }))
        .items,
    ).toEqual([]);
    expect((await browseMedia({ ...base, q: "lewd shw" })).items).toEqual([]);
    expect(
      (await browseMedia({ ...base, q: "lewd shw", includeNsfw: true })).items,
    ).toHaveLength(1);
  });
});

describe("searchTop", () => {
  it("returns up to perKind per kind, anime first, with the same tier fallback", async () => {
    const hits = await searchTop("love", { includeNsfw: false, perKind: 1 });
    expect(hits.map((h) => h.titleRomaji)).toEqual(["Love Story"]);
    const mixed = await searchTop("s", { includeNsfw: false, perKind: 8 });
    expect(mixed.map((h) => h.kind)).toEqual(
      [...mixed.map((h) => h.kind)].sort(),
    );
    const typo = await searchTop("berserc", { includeNsfw: false, perKind: 8 });
    expect(typo.map((h) => h.titleRomaji)).toEqual(["Berserk"]);
  });
});
