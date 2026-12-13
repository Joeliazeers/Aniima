import { describe, expect, it } from "vitest";
import { alternativeTitle, displayTitle } from "@/lib/display-title";

const title = (format: string | null, titleEnglish: string | null) => ({
  format,
  titleRomaji: "Naneun Honja Rebel-eop",
  titleEnglish,
});

describe("displayTitle", () => {
  it("leads manhwa and manhua with English, the romaji becomes the alternative", () => {
    const m = title("manhwa", "Solo Leveling");
    expect(displayTitle(m)).toBe("Solo Leveling");
    expect(alternativeTitle(m)).toBe("Naneun Honja Rebel-eop");
    expect(displayTitle(title("manhua", "X"))).toBe("X");
  });

  it("falls back to romaji when there is no English title", () => {
    const m = title("manhwa", null);
    expect(displayTitle(m)).toBe("Naneun Honja Rebel-eop");
    expect(alternativeTitle(m)).toBeNull();
  });

  it("leaves every other format alone", () => {
    const m = title("tv", "Solo Leveling");
    expect(displayTitle(m)).toBe("Naneun Honja Rebel-eop");
    expect(alternativeTitle(m)).toBe("Solo Leveling");
  });
});
