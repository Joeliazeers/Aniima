"use client";

import { useEffect, useOptimistic, useState, useTransition } from "react";
import { changeListEntry, removeListEntry } from "@/app/(app)/list/actions";
import {
  applyChange,
  todayIn,
  type ChangeResult,
  type EntryFields,
  type ListChange,
  type ListError,
  type ListState,
} from "@/server/list/rules";
import { useListFeedback } from "./list-feedback";
import { ERROR_MESSAGE, statusLabel, unitLabel } from "./status";

const OFFLINE = "Couldn't save. Check your connection.";

/**
 * One title's list entry with optimistic updates (docs/plan/04 §4.3): the same rules run here for the
 * instant answer and on the server for the real one; the server's re-render replaces the guess.
 */
export function useListEntry(mediaId: number, title: string, state: ListState) {
  const feedback = useListFeedback();
  // The last state the server confirmed. A re-render with new props (refresh) replaces it; so does a
  // save or an undo, for rows that "Load more" appended and refresh() never re-renders.
  const [confirmed, setConfirmed] = useState(state.entry);
  const [fromProps, setFromProps] = useState(state.entry);
  if (state.entry !== fromProps) {
    setFromProps(state.entry);
    setConfirmed(state.entry);
  }
  const [entry, setEntry] = useOptimistic<EntryFields | null>(confirmed);
  const { onRestore } = feedback;
  useEffect(() => onRestore(mediaId, setConfirmed), [onRestore, mediaId]);
  const [pending, startTransition] = useTransition();
  const { kind } = state.media;

  function describe(
    change: ListChange,
    result: Extract<ChangeResult, { ok: true }>,
  ) {
    const { entry: next, previous } = result;
    if (result.autoCompleted) return `${title} marked Completed`;
    if (!previous) return `${title} added to ${statusLabel(next.status, kind)}`;
    switch (change.type) {
      case "progress":
        return `${title} · ${unitLabel(kind)} ${String(next.progress)}`;
      case "progressVolumes":
        return `${title} · Volume ${String(next.progressVolumes)}`;
      case "startRepeat":
        return `${title}: ${kind === "anime" ? "rewatch" : "reread"} started`;
      case "edit":
        return `${title} saved`;
      case "status":
        return next.status === "planning" && previous.progress > 0
          ? `${title}: progress reset to 0`
          : `${title} marked ${statusLabel(next.status, kind)}`;
    }
  }

  /** Applies the change at once and saves it. Returns the rules' refusal, if any, without saving. */
  function change(c: ListChange): ListError | null {
    const predicted = applyChange(entry, c, state.media, todayIn(new Date()));
    if (!predicted.ok) return predicted.error;
    startTransition(async () => {
      setEntry(predicted.entry);
      try {
        const result = await changeListEntry({ mediaId, change: c });
        if (result.ok) {
          setConfirmed(result.entry);
          feedback.saved({
            mediaId,
            previous: result.previous,
            message: describe(c, result),
          });
        } else feedback.failed(ERROR_MESSAGE[result.error]);
      } catch {
        feedback.failed(OFFLINE, () => change(c));
      }
    });
    return null;
  }

  function remove() {
    startTransition(async () => {
      setEntry(null);
      try {
        const previous = await removeListEntry({ mediaId });
        setConfirmed(null);
        if (previous)
          feedback.saved({
            mediaId,
            previous,
            message: `${title} removed from your list`,
          });
      } catch {
        feedback.failed(OFFLINE, remove);
      }
    });
  }

  return { entry, media: state.media, pending, change, remove };
}
