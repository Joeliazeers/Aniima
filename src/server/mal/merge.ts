// How an imported MAL entry meets the local list (docs/plan/03, "Import": newer updated_at wins).

/** `fill_only`: the XML export has no per-entry time, so it only adds titles (decided 2026-10-14). */
export type MergeMode = "newer_wins" | "fill_only";
export type ImportDecision = "insert" | "update" | "keep";

export function importDecision(
  local: { updatedAt: Date } | null,
  remoteUpdatedAt: Date | null,
  mode: MergeMode,
): ImportDecision {
  if (!local) return "insert";
  if (mode === "fill_only" || !remoteUpdatedAt) return "keep";
  return remoteUpdatedAt > local.updatedAt ? "update" : "keep";
}

/**
 * One row per title (MAL first, docs/plan/03): two AniList IDs can land on one MAL title, and one import
 * batch must not write a title twice. The newer change wins; an undated row loses to a dated one.
 */
export function collapseByMedia<
  T extends { mediaId: number; updatedAt: Date | null },
>(rows: T[]): T[] {
  const kept = new Map<number, T>();
  for (const row of rows) {
    const held = kept.get(row.mediaId);
    const newer =
      !held ||
      (row.updatedAt !== null &&
        (held.updatedAt === null || row.updatedAt > held.updatedAt));
    if (newer) kept.set(row.mediaId, row);
  }
  return [...kept.values()];
}
