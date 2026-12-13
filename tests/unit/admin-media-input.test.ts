import { describe, expect, it } from "vitest";
import { mediaFormValues, mediaInput } from "@/server/admin/media/input";

const base = {
  kind: "anime",
  titleRomaji: "Frieren",
  synonyms: "",
  genreIds: [],
};
const parse = (fields: Record<string, unknown>) =>
  mediaInput.safeParse({ ...base, ...fields });
// One entry per failing field (a URL can fail its protocol and its host at once).
const issues = (fields: Record<string, unknown>) => [
  ...new Set((parse(fields).error?.issues ?? []).map((i) => i.path[0])),
];

describe("mediaInput", () => {
  it("turns blanks into null, splits synonyms by line, sorts and dedupes genres, derives years from dates", () => {
    const r = parse({
      titleEnglish: "  ",
      synonyms: "Sousou no Frieren\n\n  Frieren: Beyond Journey's End ",
      genreIds: ["7", "2", "7"],
      startDate: "2023-09-29",
      startYear: "1999",
      endDate: "2024-03-22",
      episodes: "28",
      chapters: "10",
      season: "fall",
      seasonYear: "2023",
      isNsfw: "on",
    });
    expect(r.success).toBe(true);
    expect(r.data).toMatchObject({
      titleEnglish: null,
      synonyms: ["Sousou no Frieren", "Frieren: Beyond Journey's End"],
      genreIds: [2, 7],
      startYear: 2023,
      endYear: 2024,
      episodes: 28,
      chapters: null, // anime: the manga counts are dropped
      season: "fall",
      isNsfw: true,
    });
  });

  it("drops an anime's season and episodes for manga (the media CHECK)", () => {
    const r = parse({
      kind: "manga",
      format: "manga",
      season: "fall",
      seasonYear: "2023",
      episodes: "3",
      chapters: "120",
    });
    expect(r.data).toMatchObject({
      season: null,
      seasonYear: null,
      episodes: null,
      chapters: 120,
    });
  });

  it("refuses a format of the other kind, a half season, an end before the start, bad numbers", () => {
    expect(issues({ format: "manga" })).toEqual(["format"]);
    expect(issues({ season: "fall" })).toEqual(["seasonYear"]);
    expect(issues({ startDate: "2024-01-02", endDate: "2024-01-01" })).toEqual([
      "endDate",
    ]);
    expect(issues({ episodes: "0" })).toEqual(["episodes"]);
    expect(issues({ episodes: "1.5" })).toEqual(["episodes"]);
    expect(issues({ startDate: "2024-02-30" })).toEqual(["startDate"]);
    expect(issues({ titleRomaji: "  " })).toEqual(["titleRomaji"]);
  });

  it("accepts cover URLs only over https on the image hosts next/image allows", () => {
    expect(
      issues({ coverUrl: "https://s4.anilist.co/file/cover.jpg" }),
    ).toEqual([]);
    expect(issues({ coverUrl: "http://s4.anilist.co/file/cover.jpg" })).toEqual(
      ["coverUrl"],
    );
    expect(
      issues({ coverUrl: "https://s4.anilist.co.evil.example/x.jpg" }),
    ).toEqual(["coverUrl"]);
    expect(issues({ bannerUrl: "javascript:alert(1)" })).toEqual(["bannerUrl"]);
  });

  it("holds a shared host to the catalog's path", () => {
    const repo =
      "https://raw.githubusercontent.com/manami-project/anime-offline-database";
    expect(issues({ coverUrl: `${repo}/master/x.png` })).toEqual([]);
    expect(
      issues({ coverUrl: "https://raw.githubusercontent.com/evil/repo/x.png" }),
    ).toEqual(["coverUrl"]);
    expect(issues({ coverUrl: `${repo}/../../evil/x.png` })).toEqual([
      "coverUrl",
    ]);
  });

  it("sanitizes the synopsis like imported text", () => {
    const r = parse({
      synopsis: 'Hi\n<script>x</script><i onclick="y">a</i>',
    });
    expect(r.data?.synopsis).toBe(
      "Hi<br>&lt;script&gt;x&lt;/script&gt;&lt;i onclick=&quot;y&quot;&gt;a",
    );
  });

  it("reads repeated genreIds from FormData", () => {
    const form = new FormData();
    form.set("titleRomaji", "X");
    form.append("genreIds", "3");
    form.append("genreIds", "1");
    expect(mediaFormValues(form)).toEqual({
      titleRomaji: "X",
      genreIds: ["3", "1"],
    });
  });
});
