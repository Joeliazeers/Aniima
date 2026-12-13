import { describe, expect, it } from "vitest";
import {
  computeDiff,
  toMalUpdate,
  toPush,
  type LocalSyncEntry,
} from "@/server/mal/sync-diff";
import type { EntryFields } from "@/server/list/rules";
import type { MalListEntry } from "@/server/providers/mal/user-list";

const fields = (over: Partial<EntryFields> = {}): EntryFields => ({
  status: "current",
  progress: 5,
  progressVolumes: 0,
  totalOverride: null,
  score: 8,
  repeatCount: 0,
  isRepeating: false,
  startedAt: "2026-01-02",
  finishedAt: null,
  notes: null,
  ...over,
});
const local = (
  malId: number | null,
  over: Partial<EntryFields> = {},
  updatedAt = "2026-05-01",
): LocalSyncEntry => ({
  kind: "anime",
  mediaId: malId ?? 0,
  malId,
  title: `T${String(malId)}`,
  entry: fields(over),
  updatedAt: new Date(updatedAt),
});
const remote = (
  malId: number,
  over: Partial<MalListEntry> = {},
): MalListEntry => ({
  kind: "anime",
  malId,
  title: null,
  status: "watching",
  score: 8,
  progress: 5,
  progressVolumes: 0,
  isRepeating: false,
  repeatCount: 0,
  startedAt: "2026-01-02",
  finishedAt: null,
  notes: "a note only MAL has",
  updatedAt: "2026-04-01T00:00:00Z",
  ...over,
});

describe("sync diff (docs/plan/03, Sync button)", () => {
  it("sorts entries into add / update / conflict / skipped / unchanged", () => {
    const diff = computeDiff(
      [
        local(1), // same on MAL (MAL's extra note is not ours to clear)
        local(2, { progress: 6 }), // local newer -> update
        local(3, { progress: 7 }, "2026-01-01"), // MAL changed later -> conflict
        local(4), // not on MAL -> add
        local(null), // custom title -> skipped
      ],
      [
        remote(1),
        remote(2),
        remote(3, { updatedAt: "2026-03-01T00:00:00Z" }),
        remote(99),
      ],
    );
    expect(diff.unchanged).toBe(1);
    expect(diff.update.map((e) => e.malId)).toEqual([2]);
    expect(diff.conflict.map((e) => e.malId)).toEqual([3]);
    expect(diff.add.map((e) => e.malId)).toEqual([4]);
    expect(diff.skipped).toBe(1);
    // Titles only on MAL (99) are left alone: no delete, no entry.
    expect(toPush(diff, "newer_wins").map((e) => e.malId)).toEqual([4, 2]);
    expect(toPush(diff, "local_wins").map((e) => e.malId)).toEqual([4, 2, 3]);
  });

  it("sends MAL's PATCH field names, the mapped status, and no empty dates or notes", () => {
    expect(toMalUpdate("anime", fields({ score: null }))).toEqual({
      status: "watching",
      score: "0",
      num_watched_episodes: "5",
      is_rewatching: "false",
      num_times_rewatched: "0",
      start_date: "2026-01-02",
    });
    expect(
      toMalUpdate(
        "manga",
        fields({
          status: "planning",
          progress: 40,
          progressVolumes: 4,
          notes: "hi",
          finishedAt: "2026-02-02",
        }),
      ),
    ).toEqual({
      status: "plan_to_read",
      score: "8",
      num_chapters_read: "40",
      num_volumes_read: "4",
      is_rereading: "false",
      num_times_reread: "0",
      start_date: "2026-01-02",
      finish_date: "2026-02-02",
      comments: "hi",
    });
  });
});
