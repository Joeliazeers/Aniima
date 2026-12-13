import type { NormalizedMedia } from "./types";

type PersonRole = NonNullable<NormalizedMedia["people"]>[number]["role"];

const PERSON_ROLES: Record<string, PersonRole> = {
  "Story & Art": "story_art",
  Story: "story",
  "Original Story": "story",
  Art: "art",
};

/** "Story & Art (vols 1-41)" → story_art. Roles we don't track (translator, assistant…) → undefined. */
export const personRole = (role: string): PersonRole | undefined =>
  PERSON_ROLES[role.replace(/\s*\(.*$/, "")];

/** Years a Postgres `date` and the smallint year columns both hold, as 4 digits. */
const MAX_YEAR = 9999;
const YEAR_DIGITS = 4;
const MONTHS = 12;

const pad = (n: number, width = 2) => String(n).padStart(width, "0");
const inRange = (n: number | null | undefined, max: number): n is number =>
  typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= max;

/** Day 0 of the next month is this month's last day; setUTCFullYear keeps years below 100 as given. */
function daysInMonth(year: number, month: number) {
  const date = new Date(0);
  date.setUTCFullYear(year, month, 0);
  return date.getUTCDate();
}

export interface DateParts {
  year?: number | null;
  month?: number | null;
  day?: number | null;
}

/**
 * 02: `date` only for a complete date, `year` whenever it is a real one. A day past the month's end
 * (AniList 81583 ends 2016-06-31) is clamped to its last day, with the raw value in `clamped`.
 */
export function providerDate({ year, month, day }: DateParts): {
  date: string | null;
  year: number | null;
  clamped?: string;
} {
  if (!inRange(year, MAX_YEAR)) return { date: null, year: null };
  if (!inRange(month, MONTHS) || !inRange(day, Infinity))
    return { date: null, year };
  const iso = (d: number) =>
    `${pad(year, YEAR_DIGITS)}-${pad(month)}-${pad(d)}`;
  const last = daysInMonth(year, month);
  return day > last
    ? { date: iso(last), year, clamped: iso(day) }
    : { date: iso(day), year };
}

type ClampedDate = NonNullable<NormalizedMedia["clampedDates"]>[number];

/** A record's four date fields, plus `clampedDates` only when a day was clamped, so clean records keep their hash. */
export function providerDates(start: DateParts, end: DateParts) {
  const s = providerDate(start);
  const e = providerDate(end);
  const clampedDates: ClampedDate[] = [
    ...(s.clamped ? [{ field: "startDate" as const, raw: s.clamped }] : []),
    ...(e.clamped ? [{ field: "endDate" as const, raw: e.clamped }] : []),
  ];
  return {
    fields: {
      startDate: s.date,
      startYear: s.year,
      endDate: e.date,
      endYear: e.year,
    },
    clampedDates: clampedDates.length ? clampedDates : undefined,
  };
}

const YOUTUBE_ID = /^[\w-]{11}$/;

/** The id goes into an embed URL: only YouTube's 11-character shape passes. */
export const youtubeIdOrNull = (id: string | null | undefined) =>
  id && YOUTUBE_ID.test(id) ? id : null;

/** youtu.be/ID, youtube.com/watch?v=ID or youtube.com/embed/ID (any youtube.com host); anything else is null. */
export function youtubeIdFromUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www|m)\./, "");
  if (host === "youtu.be") return youtubeIdOrNull(url.pathname.slice(1));
  if (host !== "youtube.com" && host !== "youtube-nocookie.com") return null;
  const embed = /^\/embed\/([^/]+)/.exec(url.pathname);
  return youtubeIdOrNull(embed?.[1] ?? url.searchParams.get("v"));
}
