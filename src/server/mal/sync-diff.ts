import type { EntryFields } from "@/server/list/rules";
import type {
  MalListEntry,
  MalStatusUpdate,
} from "@/server/providers/mal/user-list";
import type { MediaKind } from "@/server/providers/types";
import { localToMal } from "./status-map";

// The dry-run diff of a sync (docs/plan/03, "Sync button"): what pushing the local list to MAL would do.
// Pure. Nothing on MAL is ever deleted, and titles only on MAL are left alone.

export interface LocalSyncEntry {
  kind: MediaKind;
  mediaId: number;
  /** null: a custom title, or one the catalog has no MAL ID for. Skipped. */
  malId: number | null;
  title: string;
  entry: EntryFields;
  updatedAt: Date;
}

export type ConflictPolicy = "newer_wins" | "local_wins";

export interface SyncDiff {
  add: LocalSyncEntry[];
  update: LocalSyncEntry[];
  /** Different on MAL, and MAL's change is newer. */
  conflict: LocalSyncEntry[];
  skipped: number;
  unchanged: number;
}

/**
 * What MAL's PATCH gets for an entry. Dates and notes go only when set locally: an empty value would
 * clear what MAL has, and "none here" usually means "never recorded", not "remove it". A missing score
 * is sent as 0 (MAL's "no score"), since the score is the user's own choice either way.
 */
export function toMalUpdate(kind: MediaKind, e: EntryFields): MalStatusUpdate {
  const anime = kind === "anime";
  const fields: MalStatusUpdate = {
    status: localToMal(kind, e.status),
    score: String(e.score ?? 0),
    [anime ? "num_watched_episodes" : "num_chapters_read"]: String(e.progress),
    [anime ? "is_rewatching" : "is_rereading"]: String(e.isRepeating),
    [anime ? "num_times_rewatched" : "num_times_reread"]: String(e.repeatCount),
  };
  if (!anime) fields.num_volumes_read = String(e.progressVolumes);
  if (e.startedAt) fields.start_date = e.startedAt;
  if (e.finishedAt) fields.finish_date = e.finishedAt;
  if (e.notes) fields.comments = e.notes;
  return fields;
}

/** MAL's current entry in the same field names, to compare against toMalUpdate. */
function remoteFields(r: MalListEntry): MalStatusUpdate {
  const anime = r.kind === "anime";
  return {
    status: r.status,
    score: String(r.score ?? 0),
    [anime ? "num_watched_episodes" : "num_chapters_read"]: String(r.progress),
    [anime ? "is_rewatching" : "is_rereading"]: String(r.isRepeating),
    [anime ? "num_times_rewatched" : "num_times_reread"]: String(r.repeatCount),
    num_volumes_read: String(r.progressVolumes),
    start_date: r.startedAt ?? "",
    finish_date: r.finishedAt ?? "",
    comments: r.notes ?? "",
  };
}

export function computeDiff(
  locals: LocalSyncEntry[],
  remotes: MalListEntry[],
): SyncDiff {
  const onMal = new Map(
    remotes.map((r) => [`${r.kind}:${String(r.malId)}`, r]),
  );
  const diff: SyncDiff = {
    add: [],
    update: [],
    conflict: [],
    skipped: 0,
    unchanged: 0,
  };
  for (const local of locals) {
    if (local.malId === null) {
      diff.skipped++;
      continue;
    }
    const remote = onMal.get(`${local.kind}:${String(local.malId)}`);
    if (!remote) {
      diff.add.push(local);
      continue;
    }
    const want = toMalUpdate(local.kind, local.entry);
    const have = remoteFields(remote);
    if (Object.entries(want).every(([key, value]) => have[key] === value))
      diff.unchanged++;
    else if (remote.updatedAt && new Date(remote.updatedAt) > local.updatedAt)
      diff.conflict.push(local);
    else diff.update.push(local);
  }
  return diff;
}

/** The entries a sync sends under a policy. */
export const toPush = (diff: SyncDiff, policy: ConflictPolicy) => [
  ...diff.add,
  ...diff.update,
  ...(policy === "local_wins" ? diff.conflict : []),
];
