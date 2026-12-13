import { describe, expect, it } from "vitest";
import { offlineDbAdapter } from "@/server/providers/offline-db/normalize";
import { readFixtureLines } from "../../fixtures/providers/read";

const [header, ...records] = readFixtureLines("offline-db/sample.jsonl");
const byTitle = (title: string) => {
  const record = records.find((r) => (r as { title: string }).title === title);
  if (!record) throw new Error(`fixture has no offline-db entry "${title}"`);
  return offlineDbAdapter.normalize(offlineDbAdapter.parse(record));
};

describe("offline-db adapter", () => {
  it("parses every record and rejects the licence header line", () => {
    expect(records).toHaveLength(5);
    for (const r of records)
      expect(() => offlineDbAdapter.parse(r)).not.toThrow();
    expect(() => offlineDbAdapter.parse(header)).toThrow();
  });

  it("turns source URLs into cross-IDs and has no ID of its own", () => {
    const bebop = byTitle("Cowboy Bebop");
    expect(bebop.provider).toBe("offline_db");
    expect(bebop.externalIds).toEqual([
      { provider: "anidb", kind: "anime", id: 23 },
      { provider: "anilist", kind: "anime", id: 1 },
      { provider: "kitsu", kind: "anime", id: 1 },
      { provider: "mal", kind: "anime", id: 1 },
    ]);
    expect(bebop.externalIds.some((e) => e.provider === "offline_db")).toBe(
      false,
    );
  });

  it("normalizes the fields offline-db has and nothing else", () => {
    const bebop = byTitle("Cowboy Bebop");
    expect(bebop.fields).toMatchObject({
      format: "tv",
      titleRomaji: "Cowboy Bebop",
      status: "finished",
      episodes: 26,
      durationMin: 24,
      season: "spring",
      seasonYear: 1998,
      startYear: 1998,
    });
    expect(bebop.fields.synonyms?.length).toBeGreaterThan(10);
    expect(bebop.fields).not.toHaveProperty("startDate");
    expect(bebop.fields).not.toHaveProperty("synopsis");
    for (const key of ["genres", "tags", "orgs", "people", "relations"])
      expect(bebop).not.toHaveProperty(key);
  });

  it("maps UNDEFINED season and unknown counts to null", () => {
    expect(byTitle("(Title to be Announced)").fields).toMatchObject({
      format: "movie",
      status: "not_yet_released",
      episodes: null,
      durationMin: null,
      season: null,
      seasonYear: 2027,
    });
  });

  it.each([
    [{ season: "FALL", year: 2023 }, 2023],
    [{ season: "UNDEFINED" }, null],
    [{ season: "SPRING", year: 0 }, null],
  ])(
    "keeps only the year of animeSeason %o (%s), never a made-up date",
    (animeSeason, year) => {
      const entry = offlineDbAdapter.normalize(
        offlineDbAdapter.parse({ ...(records[0] as object), animeSeason }),
      );
      expect(entry.fields).toMatchObject({
        startYear: year,
        seasonYear: year,
      });
      expect(entry.fields).not.toHaveProperty("startDate");
      expect(entry).not.toHaveProperty("clampedDates");
    },
  );

  it("keeps a MAL-only entry", () => {
    const entry = records
      .map((r) => offlineDbAdapter.normalize(offlineDbAdapter.parse(r)))
      .find((m) => !m.externalIds.some((e) => e.provider === "anilist"));
    expect(entry?.externalIds).toEqual([
      { provider: "mal", kind: "anime", id: 60629 },
    ]);
  });
});
