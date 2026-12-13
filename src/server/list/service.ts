import { config } from "@/config";
import { decodeListCursor, encodeListCursor } from "./list-params";
import { cursorSort, type ListQuery } from "./list-query";
import * as repo from "./repo";
import type { ListView } from "./repo";
import {
  applyChange,
  checkSnapshot,
  todayIn,
  type ChangeResult,
  type EntryFields,
  type ListChange,
  type ListError,
  type ListState,
  type ListStatus,
  type MediaTotals,
} from "./rules";
import { slugify } from "@/server/catalog/service";
import type { mediaFormat } from "@/server/db/schema";

type MediaFormat = (typeof mediaFormat.enumValues)[number];

export type { ChangeResult, EntryFields, ListChange, ListState } from "./rules";
/** List state for the titles on screen; empty for a guest. */
export async function listStatesFor(
  userId: string | undefined,
  mediaIds: readonly number[],
): Promise<Map<number, ListState>> {
  return userId ? repo.findListStates(userId, mediaIds) : new Map();
}

export function getEntry(userId: string, mediaId: number) {
  return repo.findEntry(userId, mediaId);
}

/** Applies a change under a row lock. not_found = no such title, or another user's custom entry. */
export function changeEntry(
  userId: string,
  mediaId: number,
  change: ListChange,
): Promise<ChangeResult> {
  const today = todayIn(new Date());
  return repo.withEntry(userId, mediaId, (media, entry) => {
    if (!media) return { result: { ok: false, error: "not_found" } };
    const result = applyChange(entry, change, media, today);
    return { result, write: result.ok ? result.entry : undefined };
  });
}

export type RestoreResult = { ok: true } | { ok: false; error: ListError };

/** Undo: puts the entry back as it was (null = it wasn't on the list, so remove it). */
export function restoreEntry(
  userId: string,
  mediaId: number,
  snapshot: EntryFields | null,
): Promise<RestoreResult> {
  return repo.withEntry<RestoreResult>(userId, mediaId, (media) => {
    if (!media) return { result: { ok: false, error: "not_found" } };
    if (snapshot === null) return { result: { ok: true }, write: null };
    const error = checkSnapshot(snapshot, media);
    if (error) return { result: { ok: false, error } };
    return { result: { ok: true }, write: snapshot };
  });
}

/** Removes the title from the list; returns what Undo needs (null = it wasn't there). */
// shortcut: removing a custom title keeps its private media row (Undo needs it); deleting one behind a
// button-danger confirm (DESIGN.md) comes with Phase 7's custom-entry promotion.
export function removeEntry(userId: string, mediaId: number) {
  return repo.withEntry(userId, mediaId, (_media, entry) => ({
    result: entry,
    write: null,
  }));
}

export type { EntryRow, ListPageRow, ListView } from "./repo";
export const entryRows = repo.findEntryRows;
export const recentEntries = repo.findRecentEntries;

/** One page of /list plus the chip counts for its kind. `after` was validated by parseListParams. */
export async function listPage(
  userId: string,
  query: ListQuery,
  after: string | undefined,
) {
  const cursor = after ? decodeListCursor(cursorSort(query), after) : null;
  const [page, counts] = await Promise.all([
    repo.findListPage(userId, query, cursor, config.list.pageSize),
    repo.countByStatus(userId, query.kind),
  ]);
  return {
    rows: page.rows,
    nextCursor: page.next
      ? encodeListCursor(cursorSort(query), page.next)
      : null,
    counts,
  };
}

export const getListView = (userId: string) => repo.findListView(userId);
export const setListView = (userId: string, view: ListView) =>
  repo.saveListView(userId, view);

const DEMO_STATUSES: readonly ListStatus[] = [
  "completed",
  "completed",
  "completed",
  "current",
  "current",
  "planning",
  "planning",
  "paused",
  "dropped",
  "completed",
];
const DEMO_UNKNOWN_TOTAL = 12;
const DEMO_FIRST_DAY = Date.UTC(2024, 0, 1);
const DAY_MS = 86_400_000;

/** Dev seed only (scripts/seed-dev.ts): a deterministic list of `count` popular titles, every rule respected. */
export async function seedDemoList(
  userId: string,
  kind: ListQuery["kind"],
  count: number,
) {
  const titles = await repo.findPopularIds(kind, count);
  const day = (n: number) =>
    new Date(DEMO_FIRST_DAY + n * DAY_MS).toISOString().slice(0, 10);
  const entries = titles.map(({ id, ...media }, i) => {
    const status = DEMO_STATUSES[i % DEMO_STATUSES.length] ?? "planning";
    const total = media.total ?? DEMO_UNKNOWN_TOTAL;
    const progress = {
      completed: total,
      current: i % total,
      planning: 0,
      paused: Math.floor(total / 2),
      dropped: Math.min(2, total),
    }[status];
    return {
      mediaId: id,
      status,
      progress,
      progressVolumes: status === "completed" ? (media.volumes ?? 0) : 0,
      totalOverride:
        status === "completed" && media.total === null
          ? DEMO_UNKNOWN_TOTAL
          : null,
      score:
        status === "completed" || status === "dropped"
          ? ((i * 7) % config.list.scoreMax) + 1
          : null,
      repeatCount: 0,
      isRepeating: false,
      startedAt: status === "planning" ? null : day(i % 600),
      finishedAt: status === "completed" ? day((i % 600) + 30) : null,
      notes: null,
    } satisfies EntryFields & { mediaId: number };
  });
  await repo.replaceList(userId, entries);
  return entries.length;
}

export interface CustomEntryInput {
  kind: ListQuery["kind"];
  format: MediaFormat | null;
  title: string;
  total: number | null;
  status: ListStatus;
}

/** "Can't find it? Add custom" (04 §4.3): a private title plus its entry, under the same status rules. */
export async function addCustomEntry(
  userId: string,
  input: CustomEntryInput,
): Promise<{ ok: true; mediaId: number } | { ok: false; error: ListError }> {
  const totals: MediaTotals = {
    kind: input.kind,
    status: null,
    total: input.total,
    volumes: null,
  };
  const result = applyChange(
    null,
    { type: "status", status: input.status },
    totals,
    todayIn(new Date()),
  );
  if (!result.ok) return result;
  const mediaId = await repo.insertCustomEntry(
    userId,
    { ...input, slug: slugify(input.title) },
    result.entry,
  );
  return { ok: true, mediaId };
}
