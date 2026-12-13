import { z } from "zod";
import { config } from "@/config";
import {
  FORMATS,
  SEASONS,
  SLUG,
  SORTS,
  STATUSES,
  type BrowseFilter,
  type Kind,
  type Sort,
} from "./browse-query";

// Server half: URL search params -> canonical filter, and the keyset cursor.
// Invalid values are dropped, never a 400; defaults are never written (browse-query.ts).

const DATE = /^\d{4}-\d{2}-\d{2}$/;

type RawParams = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined) =>
  Array.isArray(v) ? v[0] : v;
const list = (v: string | string[] | undefined) =>
  (first(v) ?? "").split(",").filter(Boolean);
const sortedUnique = <T extends string>(items: T[]) =>
  [...new Set(items)].sort();
const pick = <T extends string>(allowed: readonly T[], items: string[]) =>
  sortedUnique(
    items.filter((i): i is T => (allowed as readonly string[]).includes(i)),
  );

export function parseBrowseParams(raw: RawParams): {
  filter: BrowseFilter;
  after: string | undefined;
} {
  const kind: Kind = first(raw.kind) === "manga" ? "manga" : "anime";
  const sortRaw = first(raw.sort);
  const sort = SORTS.find((s) => s === sortRaw) ?? "popularity";
  const yearN = Number(first(raw.year));
  const year =
    Number.isInteger(yearN) &&
    yearN >= config.browse.minYear &&
    yearN <= config.browse.maxYear
      ? yearN
      : undefined;
  const seasonRaw = pick(SEASONS, [first(raw.season) ?? ""])[0];
  const scoreN = Number(first(raw.score));
  const score =
    scoreN > 0 && scoreN <= config.browse.scoreMax
      ? Math.round(scoreN / config.browse.scoreStep) * config.browse.scoreStep
      : undefined;
  const filter: BrowseFilter = {
    kind,
    q: (first(raw.q) ?? "")
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, config.search.maxQueryLength),
    format: pick(FORMATS[kind], list(raw.format)),
    genre: sortedUnique(list(raw.genre).filter((g) => SLUG.test(g))),
    status: pick(STATUSES, list(raw.status)),
    sort,
  };
  if (year) filter.year = year;
  if (year && seasonRaw && kind === "anime") filter.season = seasonRaw;
  if (score) filter.score = score;
  const after = first(raw.after);
  return {
    filter,
    after: after && decodeCursor(sort, after) ? after : undefined,
  };
}

export interface CursorPosition {
  /** popularity: int; score: numeric as text; newest: `YYYY-MM-DD`. */
  value: number | string;
  id: number;
}

export const encodeCursor = (sort: Sort, value: number | string, id: number) =>
  Buffer.from(JSON.stringify([sort, value, id])).toString("base64url");

const valueSchema: Record<Sort, z.ZodType<number | string>> = {
  popularity: z.number().int().nonnegative(),
  score: z.union([z.number(), z.string().regex(/^\d+(\.\d+)?$/)]),
  newest: z.string().regex(DATE),
};

/** null for anything malformed or minted for another sort (the caller then shows page 1). */
export function decodeCursor(
  sort: Sort,
  cursor: string,
): CursorPosition | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    // A hand-edited ?after= is not an error worth logging: page 1 is the answer.
    return null;
  }
  const result = z
    .tuple([z.literal(sort), valueSchema[sort], z.number().int().positive()])
    .safeParse(parsed);
  return result.success ? { value: result.data[1], id: result.data[2] } : null;
}
