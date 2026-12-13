import type { ListStatus } from "./rules";

// /list URL state (docs/plan/04 §4.3), shared by the client controls and the server. Defaults are never
// written, so /list is the Watching tab of anime sorted by last update.

export type ListKind = "anime" | "manga";
export const LIST_SORTS = [
  "updated",
  "title",
  "score",
  "progress",
  "started",
] as const;
export type ListSort = (typeof LIST_SORTS)[number];
/** The status chip: one status, or every entry. */
export type StatusFilter = ListStatus | "all";

export interface ListQuery {
  kind: ListKind;
  status: StatusFilter;
  sort: ListSort;
  /** The sort's opposite direction (a second click on its column header). */
  reverse: boolean;
  /** Text filter within the list (title contains). */
  q: string;
}

export const DEFAULT_LIST_QUERY: ListQuery = {
  kind: "anime",
  status: "current",
  sort: "updated",
  reverse: false,
  q: "",
};

/** What a keyset cursor is tied to: a cursor from another sort or direction is ignored. */
export const cursorSort = ({ sort, reverse }: ListQuery) =>
  reverse ? `${sort}-reverse` : sort;

export function listQueryString(query: ListQuery, after?: string) {
  const params = new URLSearchParams();
  for (const key of ["kind", "status", "sort", "q"] as const)
    if (query[key] !== DEFAULT_LIST_QUERY[key]) params.set(key, query[key]);
  if (query.reverse) params.set("reverse", "1");
  if (after) params.set("after", after);
  return params.toString();
}

export const listHref = (query: ListQuery, after?: string) => {
  const qs = listQueryString(query, after);
  return qs ? `/list?${qs}` : "/list";
};
