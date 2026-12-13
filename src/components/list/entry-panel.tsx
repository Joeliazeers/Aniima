"use client";

import { useState } from "react";
import { PencilIcon, StarIcon } from "@/components/ui/icons";
import { progressLimit, type ListState } from "@/server/list/rules";
import { SCORES, toDraft } from "./entry-fields";
import { ListEntrySheet } from "./list-entry-sheet";
import { ProgressStepper } from "./progress-stepper";
import { StatusSelect } from "./status-select";
import { useListEntry } from "./use-list-entry";

/** Your score, set in place on the detail page only (cards don't offer it); 1–10 or none, like the editor. */
function ScoreSelect({
  title,
  score,
  onScore,
}: {
  title: string;
  score: number | null;
  onScore: (score: number | null) => void;
}) {
  return (
    <span className="relative inline-flex">
      <StarIcon
        aria-hidden
        className="text-ink-subtle pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
      />
      <select
        aria-label={`Your score for ${title}`}
        value={score ?? ""}
        onChange={(e) => {
          onScore(e.target.value === "" ? null : Number(e.target.value));
        }}
        className="bg-surface-1 border-border-control hover:bg-surface-2 h-11 rounded-md border pr-3 pl-9 text-sm font-medium tabular-nums"
      >
        <option value="">No score</option>
        {SCORES.map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
    </span>
  );
}

/** The detail page's "Add to list" block (plan 06): StatusSelect, the stepper and your score once listed, and Edit. */
export function EntryPanel({
  mediaId,
  title,
  state,
}: {
  mediaId: number;
  title: string;
  state: ListState;
}) {
  const list = useListEntry(mediaId, title, state);
  const [editing, setEditing] = useState(false);
  const { entry, media } = list;
  const edit = () => {
    setEditing(true);
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <StatusSelect
        kind={media.kind}
        title={title}
        status={entry?.status ?? null}
        onStatus={(status) => {
          if (list.change({ type: "status", status }) === "needs_total") edit();
        }}
        onEdit={edit}
        onRemove={list.remove}
      />
      {entry && (
        <>
          <ProgressStepper
            kind={media.kind}
            title={title}
            progress={entry.progress}
            total={media.total ?? entry.totalOverride}
            max={progressLimit(entry, media)}
            onChange={(progress) => {
              list.change({ type: "progress", progress });
            }}
          />
          <ScoreSelect
            title={title}
            score={entry.score}
            onScore={(score) => {
              list.change({ type: "edit", ...toDraft(entry), score });
            }}
          />
          <button
            type="button"
            onClick={edit}
            className="bg-surface-1 border-border-control hover:bg-surface-2 inline-flex h-11 items-center gap-2 rounded-md border px-3 text-sm font-medium"
          >
            <PencilIcon className="size-4" />
            Edit
          </button>
        </>
      )}
      {editing && (
        <ListEntrySheet
          title={title}
          list={list}
          onClose={() => {
            setEditing(false);
          }}
        />
      )}
    </div>
  );
}
