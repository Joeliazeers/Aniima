import { describe, expect, it } from "vitest";
import { currentAndNextSeason } from "@/server/catalog/season";

describe("currentAndNextSeason (Asia/Jakarta)", () => {
  it("rolls fall over into next year's winter", () => {
    expect(currentAndNextSeason(new Date("2026-10-13T00:00:00Z"))).toEqual([
      { year: 2026, season: "fall" },
      { year: 2027, season: "winter" },
    ]);
  });

  it("uses the Jakarta date, not UTC, at the year boundary", () => {
    // 2026-12-31 17:30 UTC is already 2027-01-01 00:30 WIB
    expect(currentAndNextSeason(new Date("2026-12-31T17:30:00Z"))).toEqual([
      { year: 2027, season: "winter" },
      { year: 2027, season: "spring" },
    ]);
  });
});
