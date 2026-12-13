"use client";

import { useState } from "react";
import { RepeatIcon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { progressLimit } from "@/server/list/rules";
import {
  EntryFormFields,
  toDraft,
  type Draft,
  type DraftErrors,
} from "./entry-fields";
import { ERROR_MESSAGE, unitLabel } from "./status";
import type { useListEntry } from "./use-list-entry";

type Controller = ReturnType<typeof useListEntry>;

const EMPTY_DRAFT: Draft = {
  status: "planning",
  progress: 0,
  progressVolumes: 0,
  totalOverride: null,
  score: null,
  repeatCount: 0,
  startedAt: null,
  finishedAt: null,
  notes: null,
};

/** ListEntrySheet: the full entry editor in a `Sheet`. Unsaved edits ask once before closing. */
export function ListEntrySheet({
  title,
  list,
  onClose,
}: {
  title: string;
  list: Controller;
  onClose: () => void;
}) {
  const { entry, media } = list;
  const [initial] = useState<Draft>(() =>
    entry ? toDraft(entry) : EMPTY_DRAFT,
  );
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [confirming, setConfirming] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const unit = unitLabel(media.kind).toLowerCase();

  const requestClose = () => {
    if (dirty && !confirming) setConfirming(true);
    else onClose();
  };

  const save = () => {
    const refusal = list.change({ type: "edit", ...draft });
    if (refusal === null) {
      onClose();
      return;
    }
    const limit = progressLimit({ ...draft, isRepeating: false }, media);
    setErrors(
      refusal === "needs_total"
        ? { totalOverride: `Set the last ${unit} to mark it completed` }
        : refusal === "progress_over_total" && limit !== null
          ? { progress: `This title ends at ${String(limit)}` }
          : { progress: ERROR_MESSAGE[refusal] },
    );
  };

  return (
    <Sheet
      title={title}
      closeLabel="Close editor"
      onRequestClose={requestClose}
      onSubmit={save}
      footer={
        <>
          {confirming ? (
            <p role="alert" className="text-sm">
              Discard your changes?
            </p>
          ) : (
            entry && (
              <button
                type="button"
                onClick={() => {
                  list.remove();
                  onClose();
                }}
                className="text-danger min-h-11 rounded-md text-sm font-medium"
              >
                Remove from list
              </button>
            )
          )}
          <span className="flex-1" />
          {confirming ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setConfirming(false);
                }}
                className="bg-surface-1 border-border-control hover:bg-surface-3 h-11 rounded-md border px-3.5 text-sm font-medium"
              >
                Keep editing
              </button>
              <button
                type="button"
                onClick={onClose}
                className="bg-danger-fill text-on-primary h-11 rounded-md px-3.5 text-sm font-medium"
              >
                Discard
              </button>
            </>
          ) : (
            <button
              type="submit"
              className="bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-pressed h-11 rounded-md px-5 text-sm font-medium transition-colors duration-120 ease-out motion-reduce:transition-none"
            >
              {entry ? "Save" : "Add to list"}
            </button>
          )}
        </>
      }
    >
      <EntryFormFields
        media={media}
        draft={draft}
        errors={errors}
        onDraft={(patch) => {
          setDraft((d) => ({ ...d, ...patch }));
          setErrors({});
          setConfirming(false);
        }}
      />
      {entry?.status === "completed" && !entry.isRepeating && (
        <button
          type="button"
          onClick={() => {
            list.change({ type: "startRepeat" });
            onClose();
          }}
          className="text-link mt-5 inline-flex min-h-11 items-center gap-2 text-sm font-medium"
        >
          <RepeatIcon className="size-4" />
          Start {media.kind === "anime" ? "rewatch" : "reread"}
        </button>
      )}
      {entry?.isRepeating && (
        <p className="text-ink-muted mt-5 text-sm">
          {media.kind === "anime" ? "Rewatching" : "Rereading"}: finishing it
          counts {media.kind === "anime" ? "rewatch" : "reread"}{" "}
          {entry.repeatCount + 1}.
        </p>
      )}
    </Sheet>
  );
}
