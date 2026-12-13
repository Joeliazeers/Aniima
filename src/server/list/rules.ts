import { config } from "@/config";
import type { listStatus, mediaKind, releaseStatus } from "@/server/db/schema";

// Status & progress rules, docs/plan/04 §4.3. Pure: the service runs them under a row lock, and the
// client runs the same code for its optimistic update.

export type ListStatus = (typeof listStatus.enumValues)[number];

/** Every status, in the order pickers show them (a unit test keeps it equal to the pgEnum's set). */
export const LIST_STATUSES = [
  "current",
  "completed",
  "planning",
  "paused",
  "dropped",
] as const satisfies readonly ListStatus[];

/** The user-editable part of a list_entry row. Dates are `YYYY-MM-DD`. */
export interface EntryFields {
  status: ListStatus;
  progress: number;
  progressVolumes: number;
  totalOverride: number | null;
  score: number | null;
  repeatCount: number;
  isRepeating: boolean;
  startedAt: string | null;
  finishedAt: string | null;
  notes: string | null;
}

/** What the rules need to know about the title. `total` = episodes (anime) or chapters (manga). */
export interface MediaTotals {
  kind: (typeof mediaKind.enumValues)[number];
  status: (typeof releaseStatus.enumValues)[number] | null;
  total: number | null;
  volumes: number | null;
}

/** One title as the list controls see it: its totals and the user's entry (null = not on the list). */
export interface ListState {
  media: MediaTotals;
  entry: EntryFields | null;
}

export type ListChange =
  | { type: "status"; status: ListStatus; totalOverride?: number }
  | { type: "progress"; progress: number }
  | { type: "progressVolumes"; progressVolumes: number }
  | { type: "startRepeat" }
  | ({ type: "edit" } & Omit<EntryFields, "isRepeating">);

export type ListError =
  "not_found" | "needs_total" | "progress_over_total" | "not_repeatable";

export type ChangeResult =
  | {
      ok: true;
      entry: EntryFields;
      /** The entry before this change (null = it was just added): what Undo restores. */
      previous: EntryFields | null;
      autoCompleted: boolean;
    }
  | { ok: false; error: ListError };

const NEW_ENTRY: EntryFields = {
  status: "planning",
  progress: 0,
  progressVolumes: 0,
  totalOverride: null,
  score: null,
  repeatCount: 0,
  isRepeating: false,
  startedAt: null,
  finishedAt: null,
  notes: null,
};

/** The catalog total wins; the user's "max episode/chapter" only fills an unknown one. */
function effectiveTotal(entry: EntryFields, media: MediaTotals) {
  return media.total ?? entry.totalOverride;
}

/** The highest progress the rules accept: the total, or null (no cap) on an airing title without one. */
export function progressLimit(entry: EntryFields, media: MediaTotals) {
  return media.status === "releasing" && media.total === null
    ? null
    : effectiveTotal(entry, media);
}

/** Over the total is rejected, except on an airing title with no catalog total (the override is a guess). */
function overTotal(progress: number, entry: EntryFields, media: MediaTotals) {
  const limit = progressLimit(entry, media);
  return limit !== null && progress > limit;
}

function complete(entry: EntryFields, media: MediaTotals, today: string) {
  const total = effectiveTotal(entry, media);
  return {
    ...entry,
    status: "completed" as const,
    progress: Math.max(entry.progress, total ?? 0),
    progressVolumes: media.volumes ?? entry.progressVolumes,
    finishedAt: entry.finishedAt ?? today,
    // Finishing a rewatch counts it; the first finish date is kept (MAL does the same).
    repeatCount: entry.repeatCount + (entry.isRepeating ? 1 : 0),
    isRepeating: false,
  };
}

function setStatus(
  entry: EntryFields,
  change: Extract<ListChange, { type: "status" }>,
  media: MediaTotals,
  today: string,
): ChangeResult | EntryFields {
  const next = {
    ...entry,
    status: change.status,
    // An override only fills a total the catalog doesn't know.
    totalOverride:
      media.total === null
        ? (change.totalOverride ?? entry.totalOverride)
        : entry.totalOverride,
  };
  switch (change.status) {
    case "current":
      return { ...next, startedAt: next.startedAt ?? today };
    case "planning":
      return { ...next, progress: 0, progressVolumes: 0, isRepeating: false };
    case "completed":
      if (effectiveTotal(next, media) === null)
        return { ok: false, error: "needs_total" };
      return complete({ ...next, progress: 0 }, media, today);
    case "dropped":
    case "paused":
      return next;
  }
}

function setProgress(
  entry: EntryFields,
  progress: number,
  media: MediaTotals,
  today: string,
): ChangeResult | { entry: EntryFields; autoCompleted: boolean } {
  if (overTotal(progress, entry, media))
    return { ok: false, error: "progress_over_total" };
  let next = { ...entry, progress };
  // Progress on a planned title means it was started.
  if (next.status === "planning" && progress > 0)
    next = { ...next, status: "current", startedAt: next.startedAt ?? today };
  const total = effectiveTotal(next, media);
  const finishing = next.status !== "completed" || next.isRepeating;
  if (total !== null && progress >= total && finishing && progress > 0)
    return { entry: complete(next, media, today), autoCompleted: true };
  return { entry: next, autoCompleted: false };
}

/** Applies one change to an entry (null = not on the list yet). `today` is `YYYY-MM-DD` in config.timezone. */
export function applyChange(
  previous: EntryFields | null,
  change: ListChange,
  media: MediaTotals,
  today: string,
): ChangeResult {
  const entry = previous ?? NEW_ENTRY;
  const done = (next: EntryFields, autoCompleted = false): ChangeResult =>
    // A lowered override must not leave progress stranded above it (10/5: − refused, + disabled).
    next.totalOverride !== entry.totalOverride &&
    overTotal(next.progress, next, media)
      ? { ok: false, error: "progress_over_total" }
      : { ok: true, entry: next, previous, autoCompleted };
  switch (change.type) {
    case "status": {
      const result = setStatus(entry, change, media, today);
      return "ok" in result ? result : done(result);
    }
    case "progress": {
      const result = setProgress(entry, change.progress, media, today);
      return "ok" in result ? result : done(result.entry, result.autoCompleted);
    }
    case "progressVolumes":
      if (media.volumes !== null && change.progressVolumes > media.volumes)
        return { ok: false, error: "progress_over_total" };
      return done({ ...entry, progressVolumes: change.progressVolumes });
    case "startRepeat":
      if (entry.status !== "completed" || entry.isRepeating)
        return { ok: false, error: "not_repeatable" };
      return done({ ...entry, isRepeating: true, progress: 0 });
    case "edit": {
      const result = applyEdit(entry, change, media, today);
      return "ok" in result ? result : done(result.entry, result.autoCompleted);
    }
  }
}

/**
 * The editor sheet saves every field at once. Fields the user changed run through the same rules, in
 * the order that keeps intent: progress first (it may auto-complete), then an explicit status choice.
 */
function applyEdit(
  entry: EntryFields,
  edit: Extract<ListChange, { type: "edit" }>,
  media: MediaTotals,
  today: string,
): ChangeResult | { entry: EntryFields; autoCompleted: boolean } {
  let next: EntryFields = {
    ...entry,
    totalOverride:
      media.total === null ? edit.totalOverride : entry.totalOverride,
  };
  let autoCompleted = false;
  if (edit.progress !== entry.progress) {
    const result = setProgress(next, edit.progress, media, today);
    if ("ok" in result) return result;
    ({ entry: next, autoCompleted } = result);
  }
  if (edit.status !== entry.status) {
    const result = setStatus(
      next,
      { type: "status", status: edit.status },
      media,
      today,
    );
    if ("ok" in result) return result;
    next = result;
    autoCompleted = false;
  }
  if (edit.progressVolumes !== entry.progressVolumes) {
    if (media.volumes !== null && edit.progressVolumes > media.volumes)
      return { ok: false, error: "progress_over_total" };
    next = { ...next, progressVolumes: edit.progressVolumes };
  }
  return {
    entry: {
      ...next,
      score: edit.score,
      // Like the dates: a count the user changed wins over the +1 a finished rewatch just added.
      repeatCount:
        edit.repeatCount === entry.repeatCount
          ? next.repeatCount
          : edit.repeatCount,
      // A date the user changed wins; an untouched one keeps what a status rule filled in.
      startedAt:
        edit.startedAt === entry.startedAt ? next.startedAt : edit.startedAt,
      finishedAt:
        edit.finishedAt === entry.finishedAt
          ? next.finishedAt
          : edit.finishedAt,
      notes: edit.notes?.trim() || null,
    },
    autoCompleted,
  };
}

/** Undo writes a snapshot back; it must still fit the title (a stale tab, a forged request). */
export function checkSnapshot(
  snapshot: EntryFields,
  media: MediaTotals,
): ListError | null {
  if (overTotal(snapshot.progress, snapshot, media))
    return "progress_over_total";
  if (media.volumes !== null && snapshot.progressVolumes > media.volumes)
    return "progress_over_total";
  return null;
}

/** `YYYY-MM-DD` in config.timezone (the en-CA locale formats dates that way). */
export function todayIn(now: Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: config.timezone }).format(
    now,
  );
}
