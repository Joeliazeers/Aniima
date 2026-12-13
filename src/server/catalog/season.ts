import { config } from "@/config";

const SEASONS = ["winter", "spring", "summer", "fall"] as const;
const MONTHS_PER_SEASON = 3;

/** The current and the next anime season in config.timezone (winter = Jan–Mar). */
export function currentAndNextSeason(now: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: config.timezone,
    year: "numeric",
    month: "numeric",
  }).formatToParts(now);
  const part = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value);
  const year = part("year");
  const index = Math.floor((part("month") - 1) / MONTHS_PER_SEASON);
  const next = (index + 1) % SEASONS.length;
  return [
    { year, season: SEASONS[index] ?? "winter" },
    { year: next === 0 ? year + 1 : year, season: SEASONS[next] ?? "winter" },
  ];
}

/** The current anime season in config.timezone. */
export function currentSeason(now: Date) {
  const [current] = currentAndNextSeason(now);
  return current ?? { year: now.getUTCFullYear(), season: "winter" as const };
}
