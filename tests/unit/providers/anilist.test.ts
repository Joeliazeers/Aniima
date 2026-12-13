import { describe, expect, it } from "vitest";
import { config } from "@/config";
import { anilistAdapter } from "@/server/providers/anilist/normalize";
import { anilistItems, anilistPage } from "../../fixtures/providers/read";

const items = anilistItems();
const raw = (id: number) => {
  const item = items.find((m) => m.id === id);
  if (!item) throw new Error(`fixture has no AniList media ${String(id)}`);
  return item;
};
const normalized = (id: number) =>
  anilistAdapter.normalize(anilistAdapter.parse(raw(id)));

describe("anilist adapter", () => {
  it("keeps only a well-formed YouTube trailer, for anime", () => {
    const withTrailer = (trailer: unknown, id = 1) =>
      anilistAdapter.normalize(anilistAdapter.parse({ ...raw(id), trailer }))
        .fields.trailerYoutubeId;
    expect(withTrailer({ id: "dQw4w9WgXcQ", site: "youtube" })).toBe(
      "dQw4w9WgXcQ",
    );
    expect(withTrailer({ id: "x6abc", site: "dailymotion" })).toBeNull();
    expect(withTrailer({ id: "bad id/..", site: "youtube" })).toBeNull();
    expect(withTrailer(null)).toBeNull();
  });

  it("keeps official, enabled http(s) streaming links, one per site, for anime", () => {
    const withLinks = (externalLinks: unknown) =>
      anilistAdapter.normalize(
        anilistAdapter.parse({ ...raw(1), externalLinks }),
      ).fields.streamingLinks;
    const link = (over: object) => ({
      url: "https://www.netflix.com/title/81726714",
      site: "Netflix",
      type: "STREAMING",
      icon: "https://s4.anilist.co/file/anilistcdn/link/icon/10-rVGPom8RCiwH.png",
      color: "#E50914",
      isDisabled: false,
      ...over,
    });
    expect(
      withLinks([
        link({}),
        link({ url: "https://www.netflix.com/title/other" }),
        link({ site: "Twitter", type: "SOCIAL" }),
        link({ site: "Gone", isDisabled: true }),
        link({ site: "Evil", url: "javascript:alert(1)" }),
        link({
          site: "Crunchyroll",
          url: "http://www.crunchyroll.com/attack-on-titan",
          icon: "https://evil.example/x.png",
          color: "red",
        }),
      ]),
    ).toEqual([
      {
        site: "Netflix",
        url: "https://www.netflix.com/title/81726714",
        icon: "https://s4.anilist.co/file/anilistcdn/link/icon/10-rVGPom8RCiwH.png",
        color: "#E50914",
      },
      {
        site: "Crunchyroll",
        url: "http://www.crunchyroll.com/attack-on-titan",
        icon: null,
        color: null,
      },
    ]);
    expect(withLinks([link({ type: "INFO" })])).toBeNull();
    expect(withLinks(null)).toBeNull();
  });

  it("parses every fixture item", () => {
    expect(items).toHaveLength(8);
    for (const item of items)
      expect(() => anilistAdapter.parse(item)).not.toThrow();
  });

  it("rejects a payload without a romaji title", () => {
    const { title, ...rest } = raw(1);
    expect(() =>
      anilistAdapter.parse({
        ...rest,
        title: { ...(title as object), romaji: null },
      }),
    ).toThrow();
  });

  it("normalizes an anime with its MAL cross-ID", () => {
    const bebop = normalized(1);
    expect(bebop).toMatchObject({
      provider: "anilist",
      kind: "anime",
      externalIds: [
        { provider: "anilist", kind: "anime", id: 1 },
        { provider: "mal", kind: "anime", id: 1 },
      ],
      fields: {
        format: "tv",
        titleRomaji: "Cowboy Bebop",
        status: "finished",
        episodes: 26,
        durationMin: 24,
        season: "spring",
        seasonYear: 1998,
        startDate: "1998-04-03",
        startYear: 1998,
        endDate: "1999-04-24",
        coverColor: "#f16b50",
        isNsfw: false,
      },
    });
    expect(bebop.genres).toContainEqual({ name: "Action", group: "genre" });
    expect(bebop.orgs).toContainEqual({
      name: "Sunrise",
      role: "animation_studio",
      anilistId: 14,
    });
    expect(bebop.orgs).toContainEqual({
      name: "Bandai Visual",
      role: "producer",
      anilistId: 23,
    });
    expect(bebop.relations).toContainEqual({
      target: { provider: "anilist", kind: "anime", id: 5 },
      relation: "side_story",
    });
    expect(bebop).not.toHaveProperty("people");
    expect(bebop.fields).not.toHaveProperty("chapters");
  });

  it("keeps only tags ranked at or above the configured minimum", () => {
    const tags = normalized(30002).tags ?? [];
    expect(tags.length).toBeGreaterThan(0);
    expect(tags.every((t) => t.rank >= config.catalog.tagMinRank)).toBe(true);
    const all = (raw(30002).tags as { rank: number }[]).length;
    expect(tags.length).toBeLessThan(all);
  });

  it("maps manga authors, dropping translators and staff roles", () => {
    expect(normalized(30002).people).toEqual([
      { name: "Kentarou Miura", role: "story_art", anilistId: 96868 },
      { name: "Studio Gaga", role: "story_art", anilistId: 143994 },
    ]);
    const solo = normalized(105398);
    expect(solo.people).toContainEqual({
      name: "Chu-Gong",
      role: "story",
      anilistId: 213723,
    });
    expect(solo.people).toContainEqual({
      name: "Seong-Rak Jang",
      role: "art",
      anilistId: 120178,
    });
  });

  it("derives manhwa from country, keeps novels as novel, and omits anime-only fields for manga", () => {
    const solo = normalized(105398);
    expect(solo.fields).toMatchObject({
      format: "manhwa",
      chapters: 201,
      volumes: 15,
    });
    expect(solo.fields).not.toHaveProperty("episodes");
    expect(solo.fields).not.toHaveProperty("season");
    expect(normalized(94970).fields.format).toBe("novel");
  });

  it("maps SOURCE to adaptation and unknown relation types to other", () => {
    const relations = normalized(154587).relations ?? [];
    const kinds = new Set(relations.map((r) => r.relation));
    expect(kinds).toContain("adaptation");
    expect(kinds).toContain("other");
    expect([...kinds].every((k) => k !== ("SOURCE" as string))).toBe(true);
  });

  it("stores a partial date as null but keeps its year", () => {
    const upcoming = anilistAdapter.parse({
      ...raw(195539),
      startDate: { year: 2027, month: null, day: null },
    });
    expect(anilistAdapter.normalize(upcoming).fields).toMatchObject({
      status: "not_yet_released",
      startDate: null,
      startYear: 2027,
      endDate: null,
      endYear: null,
    });
  });

  it("clamps the real 2016-06-31 end date of AniList 81583 and reports it", () => {
    const [item] = anilistPage("page-invalid-date");
    const manga = anilistAdapter.normalize(anilistAdapter.parse(item));
    expect(manga.fields).toMatchObject({
      startDate: "2011-05-02",
      endDate: "2016-06-30",
      endYear: 2016,
    });
    expect(manga.clampedDates).toEqual([
      { field: "endDate", raw: "2016-06-31" },
    ]);
  });

  it.each([
    [{ year: 2016, month: 6, day: 31 }, "2016-06-30", 2016],
    [{ year: 2015, month: 2, day: 30 }, "2015-02-28", 2015],
    [{ year: 2015, month: 2, day: 29 }, "2015-02-28", 2015],
    [{ year: 2016, month: 2, day: 29 }, "2016-02-29", 2016],
    [{ year: 2016, month: 6, day: null }, null, 2016],
    [{ year: 2016, month: null, day: null }, null, 2016],
    [{ year: 2016, month: 13, day: 1 }, null, 2016],
    [{ year: 0, month: 6, day: 30 }, null, null],
  ])("normalizes startDate %o to %s", (startDate, date, year) => {
    const media = anilistAdapter.normalize(
      anilistAdapter.parse({ ...raw(1), startDate }),
    );
    expect(media.fields).toMatchObject({ startDate: date, startYear: year });
  });

  it("reports only clamped days, so clean records keep their hash", () => {
    const withStart = (startDate: object) =>
      anilistAdapter.normalize(anilistAdapter.parse({ ...raw(1), startDate }));
    expect(withStart({ year: 2015, month: 2, day: 30 }).clampedDates).toEqual([
      { field: "startDate", raw: "2015-02-30" },
    ]);
    expect(withStart({ year: 2016, month: 2, day: 29 })).not.toHaveProperty(
      "clampedDates",
    );
    expect(normalized(1)).not.toHaveProperty("clampedDates");
  });

  it("sanitizes the HTML synopsis", () => {
    const synopsis = normalized(195539).fields.synopsis ?? "";
    expect(synopsis.startsWith("<i>Cyberpunk: Edgerunners 2</i>")).toBe(true);
    expect(synopsis).not.toMatch(/<(?!\/?(i|b|br)>)/);
  });
});
