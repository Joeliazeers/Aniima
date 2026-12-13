import { describe, expect, it } from "vitest";
import { infoRows } from "@/components/media/detail-info";
import type { MediaDetail } from "@/server/catalog/repo";

const base: MediaDetail = {
  id: 1,
  kind: "anime",
  format: "tv",
  slug: "x",
  titleRomaji: "X",
  titleEnglish: null,
  titleNative: null,
  synonyms: [],
  synopsis: null,
  status: "finished",
  episodes: 12,
  chapters: null,
  volumes: null,
  durationMin: 24,
  season: "spring",
  seasonYear: 2013,
  startDate: "2013-04-07",
  endDate: "2013-09-28",
  startYear: 2013,
  endYear: 2013,
  coverUrl: null,
  bannerUrl: null,
  trailerYoutubeId: null,
  malVideos: null,
  streamingLinks: null,
  coverColor: null,
  scoreDisplay: null,
  popularity: 0,
  isNsfw: false,
  genres: [],
  tags: [],
  orgs: [{ name: "Studio A", role: "animation_studio" }],
  people: [],
  relations: [],
};
const rows = (over: Partial<MediaDetail>) =>
  Object.fromEntries(
    infoRows({ ...base, ...over }).map((r) => [r.label, r.value]),
  );

describe("infoRows", () => {
  it("labels an anime with episodes, a dated span and the studio", () => {
    expect(rows({})).toEqual({
      Format: "TV",
      Episodes: "12",
      Duration: "24 min",
      Status: "Finished",
      Aired: "Apr 7, 2013 to Sep 28, 2013",
      Season: "Spring 2013",
      Studios: "Studio A",
    });
  });

  it("leaves out empty fields and says 'to present' for a release in progress", () => {
    const r = rows({
      kind: "manga",
      format: "manga",
      episodes: null,
      durationMin: null,
      season: null,
      seasonYear: null,
      chapters: 100,
      status: "releasing",
      endDate: null,
      endYear: null,
      orgs: [],
      people: [{ name: "A", role: "story_art" }],
    });
    expect(r).toEqual({
      Format: "Manga",
      Chapters: "100",
      Status: "Releasing",
      Published: "Apr 7, 2013 to present",
      "Story & art": "A",
    });
  });

  it("falls back to the year when only the year is known and caps synonyms", () => {
    const r = rows({
      startDate: null,
      endDate: null,
      endYear: null,
      synonyms: ["a", "b", "c", "d", "e", "f"],
    });
    expect(r["Aired"]).toBe("2013");
    expect(r["Also known as"]).toBe("a · b · c · d · e");
  });
});
