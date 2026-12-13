import { describe, expect, it } from "vitest";
import { toMalXml } from "@/server/list/export";
import type { ExportRow } from "@/server/list/repo";

const row = (over: Partial<ExportRow>): ExportRow => ({
  kind: "anime",
  title: "Tom & Jerry",
  malId: 5,
  status: "current",
  progress: 3,
  progressVolumes: 0,
  totalOverride: null,
  score: 8,
  repeatCount: 0,
  isRepeating: false,
  startedAt: null,
  finishedAt: null,
  notes: null,
  updatedAt: new Date(0),
  ...over,
});

describe("MAL XML export", () => {
  it("maps status through status-map, escapes text, skips titles without a MAL id", () => {
    const xml = toMalXml([
      row({}),
      row({ malId: null, title: "Custom" }),
      row({ kind: "manga", malId: 9, status: "planning", title: "M" }),
    ]);
    expect(xml).toContain("<series_title>Tom &#38; Jerry</series_title>");
    expect(xml).toContain("<my_status>Watching</my_status>");
    expect(xml).toContain("<my_status>Plan to Read</my_status>");
    expect(xml).toContain("<my_start_date>0000-00-00</my_start_date>");
    expect(xml).not.toContain("Custom");
  });

  it("drops control characters XML 1.0 forbids, keeps tabs and newlines", () => {
    const xml = toMalXml([row({ notes: "a\vb\fc\td\ne" })]);
    expect(xml).toContain("<my_comments>abc\td\ne</my_comments>");
  });
});
