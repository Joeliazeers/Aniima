import { readFileSync } from "node:fs";

const DIR = "tests/fixtures/providers";

export const readFixture = (path: string): unknown =>
  JSON.parse(readFileSync(`${DIR}/${path}`, "utf8"));

export const readFixtureLines = (path: string): unknown[] =>
  readFileSync(`${DIR}/${path}`, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as unknown);

interface AnilistPage {
  data: { Page: { media: Record<string, unknown>[] } };
}

export const anilistPage = (page: string): Record<string, unknown>[] =>
  (readFixture(`anilist/${page}.json`) as AnilistPage).data.Page.media;

/** Every AniList media item across the three page fixtures. */
export const anilistItems = (): Record<string, unknown>[] =>
  ["page-ids", "page-novel", "page-upcoming"].flatMap(anilistPage);
