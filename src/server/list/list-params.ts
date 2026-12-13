import { config } from "@/config";
import {
  cursorSort,
  DEFAULT_LIST_QUERY,
  LIST_SORTS,
  type ListQuery,
  type StatusFilter,
} from "./list-query";
import { LIST_STATUSES } from "./rules";

// Server half of /list URL state: params -> canonical query (invalid values dropped, never a 400), and
// the keyset cursor. A cursor carries its sort; one from another sort is ignored.

type RawParams = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined) =>
  Array.isArray(v) ? v[0] : v;
const oneOf = <T extends string>(
  allowed: readonly T[],
  v: string | undefined,
) => allowed.find((a) => a === v);

const STATUS_FILTERS: readonly StatusFilter[] = [...LIST_STATUSES, "all"];

export function parseListParams(raw: RawParams): {
  query: ListQuery;
  after: string | undefined;
} {
  const query: ListQuery = {
    kind: first(raw.kind) === "manga" ? "manga" : "anime",
    status:
      oneOf(STATUS_FILTERS, first(raw.status)) ?? DEFAULT_LIST_QUERY.status,
    sort: oneOf(LIST_SORTS, first(raw.sort)) ?? DEFAULT_LIST_QUERY.sort,
    reverse: first(raw.reverse) === "1",
    q: (first(raw.q) ?? "")
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, config.search.maxQueryLength),
  };
  const after = first(raw.after);
  return {
    query,
    after:
      after && decodeListCursor(cursorSort(query), after) ? after : undefined,
  };
}

/** Where a page ended: the sort key as Postgres printed it (text, so no precision is lost) and the id. */
export interface ListCursor {
  key: string;
  id: number;
}

export const encodeListCursor = (sort: string, { key, id }: ListCursor) =>
  Buffer.from(JSON.stringify([sort, key, id])).toString("base64url");

export function decodeListCursor(
  sort: string,
  cursor: string,
): ListCursor | null {
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(cursor, "base64url").toString(),
    );
    if (
      Array.isArray(parsed) &&
      parsed[0] === sort &&
      typeof parsed[1] === "string" &&
      Number.isSafeInteger(parsed[2])
    )
      return { key: parsed[1], id: parsed[2] as number };
  } catch {
    // Not base64url JSON: a hand-edited or truncated URL. Treated as no cursor.
  }
  return null;
}
