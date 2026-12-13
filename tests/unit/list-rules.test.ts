import { describe, expect, it } from "vitest";
import { toDraft } from "@/components/list/entry-fields";
import { listStatus } from "@/server/db/schema";
import {
  applyChange,
  checkSnapshot,
  LIST_STATUSES,
  todayIn,
  type EntryFields,
  type ListChange,
  type MediaTotals,
} from "@/server/list/rules";

const TODAY = "2026-10-14";
const EARLIER = "2026-09-01";

const finished: MediaTotals = {
  kind: "anime",
  status: "finished",
  total: 12,
  volumes: null,
};
const airingUnknown: MediaTotals = {
  ...finished,
  status: "releasing",
  total: null,
};
const finishedUnknown: MediaTotals = { ...finished, total: null };
const manga: MediaTotals = {
  kind: "manga",
  status: "finished",
  total: 100,
  volumes: 10,
};

function entry(over: Partial<EntryFields> = {}): EntryFields {
  return {
    status: "current",
    progress: 3,
    progressVolumes: 0,
    totalOverride: null,
    score: null,
    repeatCount: 0,
    isRepeating: false,
    startedAt: EARLIER,
    finishedAt: null,
    notes: null,
    ...over,
  };
}

function apply(prev: EntryFields | null, change: ListChange, media = finished) {
  const result = applyChange(prev, change, media, TODAY);
  if (!result.ok) throw new Error(`expected ok, got ${result.error}`);
  return result;
}

describe("list rules (docs/plan/04 §4.3)", () => {
  it("LIST_STATUSES is exactly the list_status pgEnum", () => {
    expect([...LIST_STATUSES].sort()).toEqual(
      [...listStatus.enumValues].sort(),
    );
  });

  it("adding with a status creates the entry; previous is null so Undo removes it", () => {
    const r = apply(null, { type: "status", status: "planning" });
    expect(r.entry).toMatchObject({ status: "planning", progress: 0 });
    expect(r.previous).toBeNull();
  });

  it("current sets started_at only when empty", () => {
    expect(
      apply(null, { type: "status", status: "current" }).entry.startedAt,
    ).toBe(TODAY);
    const kept = apply(entry({ status: "paused" }), {
      type: "status",
      status: "current",
    });
    expect(kept.entry.startedAt).toBe(EARLIER);
  });

  it("completed sets progress to the catalog total and finished_at", () => {
    const r = apply(entry(), { type: "status", status: "completed" });
    expect(r.entry).toMatchObject({
      status: "completed",
      progress: 12,
      finishedAt: TODAY,
    });
    expect(r.autoCompleted).toBe(false);
  });

  it("completed with an unknown total needs the user's max, then stores it", () => {
    const missing = applyChange(
      entry(),
      { type: "status", status: "completed" },
      finishedUnknown,
      TODAY,
    );
    expect(missing).toEqual({ ok: false, error: "needs_total" });
    const r = apply(
      entry(),
      { type: "status", status: "completed", totalOverride: 26 },
      finishedUnknown,
    );
    expect(r.entry).toMatchObject({
      status: "completed",
      progress: 26,
      totalOverride: 26,
    });
  });

  it("an override is ignored when the catalog knows the total", () => {
    const r = apply(entry(), {
      type: "status",
      status: "completed",
      totalOverride: 99,
    });
    expect(r.entry).toMatchObject({ progress: 12, totalOverride: null });
  });

  it("completed on manga fills volumes from the catalog", () => {
    const r = apply(
      entry({ progressVolumes: 2 }),
      { type: "status", status: "completed" },
      manga,
    );
    expect(r.entry).toMatchObject({ progress: 100, progressVolumes: 10 });
  });

  it("planning resets progress and keeps the old entry for Undo", () => {
    const before = entry({ progress: 7 });
    const r = apply(before, { type: "status", status: "planning" });
    expect(r.entry.progress).toBe(0);
    expect(r.previous).toEqual(before);
  });

  it.each(["dropped", "paused"] as const)("%s keeps progress", (status) => {
    expect(
      apply(entry({ progress: 5 }), { type: "status", status }).entry.progress,
    ).toBe(5);
  });

  it("progress reaching the total auto-completes", () => {
    const r = apply(entry({ progress: 11 }), {
      type: "progress",
      progress: 12,
    });
    expect(r.entry).toMatchObject({
      status: "completed",
      progress: 12,
      finishedAt: TODAY,
    });
    expect(r.autoCompleted).toBe(true);
    expect(r.previous?.status).toBe("current");
  });

  it("progress reaching total_override auto-completes", () => {
    const r = apply(
      entry({ totalOverride: 4 }),
      { type: "progress", progress: 4 },
      finishedUnknown,
    );
    expect(r.autoCompleted).toBe(true);
  });

  it("progress below the total doesn't complete, and lowering a completed entry keeps it completed", () => {
    expect(
      apply(entry(), { type: "progress", progress: 4 }).autoCompleted,
    ).toBe(false);
    const lowered = apply(entry({ status: "completed", progress: 12 }), {
      type: "progress",
      progress: 10,
    });
    expect(lowered.entry.status).toBe("completed");
  });

  it("progress on a planned title starts it", () => {
    const r = apply(
      entry({ status: "planning", progress: 0, startedAt: null }),
      {
        type: "progress",
        progress: 1,
      },
    );
    expect(r.entry).toMatchObject({ status: "current", startedAt: TODAY });
  });

  it("progress over a known total is rejected", () => {
    const r = applyChange(
      entry(),
      { type: "progress", progress: 13 },
      finished,
      TODAY,
    );
    expect(r).toEqual({ ok: false, error: "progress_over_total" });
    const override = applyChange(
      entry({ totalOverride: 5 }),
      { type: "progress", progress: 6 },
      finishedUnknown,
      TODAY,
    );
    expect(override).toEqual({ ok: false, error: "progress_over_total" });
  });

  it("an airing title with no catalog total takes progress past the override", () => {
    const r = apply(
      entry({ totalOverride: 5 }),
      { type: "progress", progress: 9 },
      airingUnknown,
    );
    expect(r.entry.progress).toBe(9);
    expect(
      apply(entry(), { type: "progress", progress: 40 }, airingUnknown)
        .autoCompleted,
    ).toBe(false);
  });

  it("rewatch: start on a completed entry, finish counts it once", () => {
    const done = entry({
      status: "completed",
      progress: 12,
      finishedAt: EARLIER,
    });
    const started = apply(done, { type: "startRepeat" });
    expect(started.entry).toMatchObject({
      isRepeating: true,
      progress: 0,
      status: "completed",
    });
    const finishedAgain = apply(started.entry, {
      type: "progress",
      progress: 12,
    });
    expect(finishedAgain.entry).toMatchObject({
      isRepeating: false,
      repeatCount: 1,
      progress: 12,
      finishedAt: EARLIER,
    });
    expect(finishedAgain.autoCompleted).toBe(true);
  });

  it("rewatch only starts from completed, not while one is running", () => {
    expect(
      applyChange(entry(), { type: "startRepeat" }, finished, TODAY),
    ).toEqual({
      ok: false,
      error: "not_repeatable",
    });
    const repeating = entry({ status: "completed", isRepeating: true });
    expect(
      applyChange(repeating, { type: "startRepeat" }, finished, TODAY).ok,
    ).toBe(false);
  });

  it("volumes are capped by the catalog's volume count", () => {
    expect(
      applyChange(
        entry(),
        { type: "progressVolumes", progressVolumes: 11 },
        manga,
        TODAY,
      ).ok,
    ).toBe(false);
    expect(
      apply(entry(), { type: "progressVolumes", progressVolumes: 10 }, manga)
        .entry.progressVolumes,
    ).toBe(10);
  });

  const edit = (
    e: EntryFields,
    over: Partial<EntryFields> = {},
  ): ListChange => {
    return { type: "edit", ...toDraft({ ...e, ...over }) };
  };

  it("edit trims notes, stores blank as null, and lets a date be cleared", () => {
    const e = entry();
    const r = apply(e, edit(e, { score: 8, notes: "   ", startedAt: null }));
    expect(r.entry).toMatchObject({ score: 8, startedAt: null, notes: null });
  });

  it("edit: a typed rewatch count is kept, and wins over the +1 of a finished rewatch", () => {
    const e = entry({ status: "completed", progress: 12, repeatCount: 2 });
    expect(apply(e, edit(e, { repeatCount: 5 })).entry.repeatCount).toBe(5);
    const rewatching = { ...e, isRepeating: true, progress: 3 };
    const r = apply(rewatching, edit(rewatching, { progress: 12 }));
    expect(r.entry.repeatCount).toBe(3);
  });

  it("edit: progress to the total with the status untouched auto-completes", () => {
    const e = entry({ progress: 3 });
    const r = apply(e, edit(e, { progress: 12 }));
    expect(r.entry).toMatchObject({ status: "completed", progress: 12 });
    expect(r.autoCompleted).toBe(true);
  });

  it("edit: an explicit status wins over the progress rule", () => {
    const e = entry({ progress: 3 });
    const r = apply(e, edit(e, { progress: 5, status: "paused" }));
    expect(r.entry).toMatchObject({ status: "paused", progress: 5 });
  });

  it("edit: lowering the override below progress is refused", () => {
    const e = entry({ progress: 10, totalOverride: 20 });
    expect(
      applyChange(e, edit(e, { totalOverride: 5 }), finishedUnknown, TODAY),
    ).toEqual({ ok: false, error: "progress_over_total" });
    expect(
      apply(e, edit(e, { totalOverride: 12 }), finishedUnknown).entry
        .totalOverride,
    ).toBe(12);
  });

  it("edit: completed with an unknown total takes the override from the same save", () => {
    const e = entry();
    const r = apply(
      e,
      edit(e, { status: "completed", totalOverride: 24 }),
      finishedUnknown,
    );
    expect(r.entry).toMatchObject({
      status: "completed",
      progress: 24,
      finishedAt: TODAY,
    });
    const missing = applyChange(
      e,
      edit(e, { status: "completed" }),
      finishedUnknown,
      TODAY,
    );
    expect(missing).toEqual({ ok: false, error: "needs_total" });
  });

  it("checkSnapshot refuses a snapshot past the total", () => {
    expect(checkSnapshot(entry({ progress: 13 }), finished)).toBe(
      "progress_over_total",
    );
    expect(checkSnapshot(entry({ progress: 12 }), finished)).toBeNull();
  });

  it("todayIn uses Asia/Jakarta (UTC+7)", () => {
    expect(todayIn(new Date("2026-10-14T17:30:00Z"))).toBe("2026-10-15");
    expect(todayIn(new Date("2026-10-14T16:59:00Z"))).toBe("2026-10-14");
  });
});
