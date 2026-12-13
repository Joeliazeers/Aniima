"use client";

import { useActionState, useId, useState } from "react";
import {
  createCustomEntry,
  type CustomEntryState,
} from "@/app/(app)/list/custom/actions";
import {
  SubmitButton,
  useKeepInputSubmit,
} from "@/components/auth/submit-button";
import { FORMAT_LABEL } from "@/components/media/labels";
import { Segmented } from "@/components/ui/segmented";
import { TextField } from "@/components/ui/text-field";
import { config } from "@/config";
import { FORMATS } from "@/server/catalog/browse-query";
import type { ListKind } from "@/server/list/list-query";
import { LIST_STATUSES } from "@/server/list/rules";
import { statusLabel, unitLabel } from "./status";

const INITIAL: CustomEntryState = { errors: {} };
const SELECT =
  "bg-surface-1 border-border-control h-11 w-full rounded-md border px-3 text-base";

/** The minimal fields plan 04 asks for: title, kind, format, total (optional), plus the starting status. */
export function CustomEntryForm({
  title,
  kind: initialKind,
}: {
  title: string;
  kind: ListKind;
}) {
  const [state, action, pending] = useActionState(createCustomEntry, INITIAL);
  const submit = useKeepInputSubmit(action);
  const [kind, setKind] = useState(initialKind);
  const id = useId();
  const unit = unitLabel(kind).toLowerCase();
  return (
    <form onSubmit={submit} className="grid gap-5">
      <TextField
        label="Title"
        name="title"
        required
        maxLength={config.list.customTitleMaxLength}
        defaultValue={title}
        error={state.errors.title}
      />
      <div className="grid gap-1.5">
        <span aria-hidden className="text-sm font-medium">
          Kind
        </span>
        <input type="hidden" name="kind" value={kind} />
        <Segmented
          label="Kind"
          items={[
            { id: "anime", label: "Anime" },
            { id: "manga", label: "Manga" },
          ]}
          value={kind}
          onValueChange={(next) => {
            setKind(next === "manga" ? "manga" : "anime");
          }}
        />
      </div>
      <div className="grid gap-1.5">
        <label htmlFor={`${id}-format`} className="text-sm font-medium">
          Format
        </label>
        <select id={`${id}-format`} name="format" key={kind} className={SELECT}>
          <option value="">Not sure</option>
          {FORMATS[kind].map((f) => (
            <option key={f} value={f}>
              {FORMAT_LABEL[f] ?? f}
            </option>
          ))}
        </select>
      </div>
      <TextField
        label={`Total ${unit}s`}
        name="total"
        type="number"
        inputMode="numeric"
        min={1}
        hint="Leave empty if you don't know yet"
        error={state.errors.total}
      />
      <div className="grid gap-1.5">
        <label htmlFor={`${id}-status`} className="text-sm font-medium">
          Status
        </label>
        <select
          id={`${id}-status`}
          name="status"
          defaultValue="planning"
          className={SELECT}
        >
          {LIST_STATUSES.map((s) => (
            <option key={s} value={s}>
              {statusLabel(s, kind)}
            </option>
          ))}
        </select>
      </div>
      <p className="text-ink-muted text-sm">
        Only you can see it. It counts in your stats but never shows up in
        recommendations.
      </p>
      <SubmitButton pending={pending}>Add to my list</SubmitButton>
    </form>
  );
}
