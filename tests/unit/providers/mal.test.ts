import { describe, expect, it } from "vitest";
import { malAdapters } from "@/server/providers/mal/normalize";
import { readFixture } from "../../fixtures/providers/read";

const normalized = (kind: "anime" | "manga", id: number) => {
  const adapter = malAdapters[kind];
  return adapter.normalize(
    adapter.parse(readFixture(`mal/${kind}-${String(id)}.json`)),
  );
};

describe("mal adapter", () => {
  it("keeps MAL's YouTube PVs, oldest first; no videos field = not supplied", () => {
    const adapter = malAdapters.anime;
    const base = readFixture("mal/anime-1.json") as object;
    const withVideos = (videos: unknown) =>
      adapter.normalize(adapter.parse({ ...base, videos })).fields;
    expect(
      withVideos([
        { id: 31, title: "PV 2", url: "https://youtu.be/LHtdKWJdif4" },
        {
          id: 30,
          title: "PV 1",
          url: "https://www.youtube.com/watch?v=KKzmOh4SuBc",
        },
        { id: 32, title: "CM", url: "https://vimeo.com/123" },
        { id: 33, title: "Bad", url: "https://youtu.be/not-an-id" },
      ]).malVideos,
    ).toEqual([
      { youtubeId: "KKzmOh4SuBc", title: "PV 1" },
      { youtubeId: "LHtdKWJdif4", title: "PV 2" },
    ]);
    expect(withVideos([]).malVideos).toEqual([]);
    expect(
      withVideos(
        [3, 1, 2].map((id) => ({
          id,
          title: `PV ${String(id)}`,
          url: `https://youtu.be/aaaaaaaaaa${String(id)}`,
        })),
      ).malVideos,
    ).toEqual([
      { youtubeId: "aaaaaaaaaa1", title: "PV 1" },
      { youtubeId: "aaaaaaaaaa2", title: "PV 2" },
    ]);
    expect("malVideos" in withVideos(undefined)).toBe(false);
  });

  it("normalizes an anime", () => {
    const bebop = normalized("anime", 1);
    expect(bebop).toMatchObject({
      provider: "mal",
      kind: "anime",
      externalIds: [{ provider: "mal", kind: "anime", id: 1 }],
      fields: {
        format: "tv",
        titleRomaji: "Cowboy Bebop",
        titleEnglish: "Cowboy Bebop",
        status: "finished",
        episodes: 26,
        durationMin: 24,
        season: "spring",
        seasonYear: 1998,
        startDate: "1998-04-03",
        scoreMal: 8.75,
        isNsfw: false,
      },
      orgs: [{ name: "Sunrise", role: "animation_studio" }],
    });
    expect(bebop.relations).toContainEqual({
      target: { provider: "mal", kind: "anime", id: 5 },
      relation: "side_story",
    });
    expect(bebop).not.toHaveProperty("people");
  });

  it("splits MAL's mixed genre list into genre, theme and demographic", () => {
    expect(normalized("anime", 1).genres).toEqual([
      { name: "Action", group: "genre" },
      { name: "Adult Cast", group: "theme" },
      { name: "Award Winning", group: "genre" },
      { name: "Sci-Fi", group: "genre" },
      { name: "Space", group: "theme" },
    ]);
    expect(normalized("manga", 2).genres).toContainEqual({
      name: "Seinen",
      group: "demographic",
    });
  });

  it("normalizes a releasing manga with authors and serialization", () => {
    const berserk = normalized("manga", 2);
    expect(berserk.fields).toMatchObject({
      format: "manga",
      status: "releasing",
      chapters: null,
      volumes: null,
      startDate: "1989-08-25",
      endDate: null,
      endYear: null,
    });
    expect(berserk.fields).not.toHaveProperty("episodes");
    expect(berserk.orgs).toEqual([
      { name: "Young Animal", role: "serialization" },
    ]);
    expect(berserk.people).toEqual([
      { name: "Kentarou Miura", role: "story_art" },
      { name: "Studio Gaga", role: "art" },
    ]);
  });

  it("keeps manhwa and escapes the plain-text synopsis", () => {
    const solo = normalized("manga", 121496);
    expect(solo.fields).toMatchObject({
      format: "manhwa",
      chapters: 201,
      endDate: "2023-05-31",
    });
    expect(solo.fields.synopsis).toContain("&quot;the Gate&quot;");
    expect(solo.fields.synopsis).toContain("<br>");
    expect(solo.fields.synopsis).not.toMatch(/<(?!br>)/);
  });

  const withDates = (start_date?: string, end_date?: string) =>
    malAdapters.manga.normalize(
      malAdapters.manga.parse({
        ...(readFixture("mal/manga-2.json") as object),
        start_date,
        end_date,
      }),
    );

  it.each([
    ["2016-06-31", "2016-06-30", 2016],
    ["2015-02-30", "2015-02-28", 2015],
    ["2015-02-29", "2015-02-28", 2015],
    ["2016-02-29", "2016-02-29", 2016],
    ["2016-06", null, 2016],
    ["2016", null, 2016],
    ["2016-13-01", null, 2016],
    ["not-a-date", null, null],
  ])("normalizes start_date %s to %s", (start, date, year) => {
    expect(withDates(start).fields).toMatchObject({
      startDate: date,
      startYear: year,
    });
  });

  it("reports only clamped days, so clean records keep their hash", () => {
    expect(withDates("2011-05-02", "2016-06-31").clampedDates).toEqual([
      { field: "endDate", raw: "2016-06-31" },
    ]);
    expect(withDates("2016-02-29", "2016")).not.toHaveProperty("clampedDates");
    expect(normalized("manga", 2)).not.toHaveProperty("clampedDates");
  });

  it("treats MAL's 0 counts and missing fields as unknown", () => {
    const adapter = malAdapters.anime;
    const minimal = adapter.normalize(
      adapter.parse({
        id: 9,
        title: "X",
        media_type: "unknown",
        status: "?",
        num_episodes: 0,
      }),
    );
    expect(minimal.fields).toMatchObject({
      format: null,
      status: null,
      episodes: null,
      startDate: null,
      startYear: null,
      synopsis: null,
      coverUrl: null,
    });
  });

  it("leaves relations out when the payload has none (season lists), so they aren't wiped", () => {
    const raw = readFixture("mal/anime-1.json") as Record<string, unknown>;
    const seasonItem = { ...raw };
    delete seasonItem.related_anime;
    delete seasonItem.related_manga;
    const record = malAdapters.anime.normalize(
      malAdapters.anime.parse(seasonItem),
    );
    expect("relations" in record).toBe(false);
    const full = malAdapters.anime.normalize(malAdapters.anime.parse(raw));
    expect(full.relations?.length).toBeGreaterThan(0);
  });
});
