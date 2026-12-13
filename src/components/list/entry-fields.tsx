"use client";

import { useId } from "react";
import { cx } from "@/components/ui/cx";
import { CheckIcon } from "@/components/ui/icons";
import { TextField } from "@/components/ui/text-field";
import { config } from "@/config";
import {
  LIST_STATUSES,
  type EntryFields,
  type MediaTotals,
} from "@/server/list/rules";
import { STATUS_ICON, STATUS_TEXT, statusLabel, unitLabel } from "./status";

export type Draft = Omit<EntryFields, "isRepeating">;
export const toDraft = ({
  status,
  progress,
  progressVolumes,
  totalOverride,
  score,
  repeatCount,
  startedAt,
  finishedAt,
  notes,
}: EntryFields): Draft => ({
  status,
  progress,
  progressVolumes,
  totalOverride,
  score,
  repeatCount,
  startedAt,
  finishedAt,
  notes,
});
export type DraftErrors = Partial<Record<"progress" | "totalOverride", string>>;

export const SCORES = Array.from(
  { length: config.list.scoreMax - config.list.scoreMin + 1 },
  (_, i) => config.list.scoreMin + i,
);

/** Empty input = null; anything else must be a whole number (the browser already refuses letters). */
const toCount = (value: string) => (value === "" ? null : Number(value));

/** The editor's fields (DESIGN.md sheet: status, progress, total override, score, dates, notes). */
export function EntryFormFields({
  media,
  draft,
  errors,
  onDraft,
}: {
  media: MediaTotals;
  draft: Draft;
  errors: DraftErrors;
  onDraft: (patch: Partial<Draft>) => void;
}) {
  const id = useId();
  const unit = unitLabel(media.kind);
  const total = media.total ?? draft.totalOverride;
  return (
    <div className="grid gap-5">
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">Status</legend>
        <div className="grid grid-cols-2 gap-2">
          {LIST_STATUSES.map((s) => {
            const Icon = STATUS_ICON[s];
            const selected = draft.status === s;
            return (
              <label
                key={s}
                className={cx(
                  "has-focus-visible:outline-focus-ring flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-2",
                  selected
                    ? "bg-surface-3 border-hairline-strong text-ink"
                    : "border-border-control text-ink-muted hover:bg-surface-1",
                )}
              >
                <input
                  type="radio"
                  name={`${id}-status`}
                  value={s}
                  checked={selected}
                  onChange={() => {
                    onDraft({ status: s });
                  }}
                  className="sr-only"
                />
                <Icon className={`size-4 shrink-0 ${STATUS_TEXT[s]}`} />
                <span className="flex-1">{statusLabel(s, media.kind)}</span>
                {selected && <CheckIcon className="size-4" />}
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="grid grid-cols-2 gap-3">
        <TextField
          label={`${unit}s ${total === null ? "" : `(of ${String(total)})`}`}
          name="progress"
          type="number"
          inputMode="numeric"
          min={0}
          max={config.list.countMax}
          value={draft.progress}
          error={errors.progress}
          onChange={(e) => {
            onDraft({ progress: toCount(e.target.value) ?? 0 });
          }}
        />
        {media.total === null && (
          <TextField
            label={`Last ${unit.toLowerCase()}`}
            name="totalOverride"
            type="number"
            inputMode="numeric"
            min={1}
            max={config.list.countMax}
            value={draft.totalOverride ?? ""}
            hint="Unknown in the catalog"
            error={errors.totalOverride}
            onChange={(e) => {
              onDraft({ totalOverride: toCount(e.target.value) });
            }}
          />
        )}
        {media.kind === "manga" && (
          <TextField
            label={`Volumes${media.volumes === null ? "" : ` (of ${String(media.volumes)})`}`}
            name="progressVolumes"
            type="number"
            inputMode="numeric"
            min={0}
            max={media.volumes ?? undefined}
            value={draft.progressVolumes}
            onChange={(e) => {
              onDraft({ progressVolumes: toCount(e.target.value) ?? 0 });
            }}
          />
        )}
      </div>

      <div className="grid gap-1.5">
        <label htmlFor={`${id}-score`} className="text-sm font-medium">
          Your score
        </label>
        <select
          id={`${id}-score`}
          value={draft.score ?? ""}
          onChange={(e) => {
            onDraft({ score: toCount(e.target.value) });
          }}
          className="bg-surface-1 border-border-control h-11 rounded-md border px-3 text-base"
        >
          <option value="">No score</option>
          {SCORES.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </div>

      {draft.status === "completed" && (
        <TextField
          label={`Times ${media.kind === "anime" ? "rewatched" : "reread"}`}
          name="repeatCount"
          type="number"
          inputMode="numeric"
          min={0}
          max={config.list.repeatCountMax}
          value={draft.repeatCount}
          hint="Not counting the first time"
          onChange={(e) => {
            onDraft({ repeatCount: toCount(e.target.value) ?? 0 });
          }}
        />
      )}

      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Started"
          name="startedAt"
          type="date"
          value={draft.startedAt ?? ""}
          onChange={(e) => {
            onDraft({ startedAt: e.target.value || null });
          }}
        />
        <TextField
          label="Finished"
          name="finishedAt"
          type="date"
          value={draft.finishedAt ?? ""}
          onChange={(e) => {
            onDraft({ finishedAt: e.target.value || null });
          }}
        />
      </div>

      <div className="grid gap-1.5">
        <label htmlFor={`${id}-notes`} className="text-sm font-medium">
          Notes
        </label>
        <textarea
          id={`${id}-notes`}
          rows={3}
          maxLength={config.list.notesMaxLength}
          value={draft.notes ?? ""}
          onChange={(e) => {
            onDraft({ notes: e.target.value });
          }}
          aria-describedby={`${id}-notes-count`}
          className="bg-surface-1 border-border-control rounded-md border px-3 py-2 text-base"
        />
        <p id={`${id}-notes-count`} className="text-ink-subtle text-xs">
          {draft.notes?.length ?? 0} / {config.list.notesMaxLength}
        </p>
      </div>
    </div>
  );
}
