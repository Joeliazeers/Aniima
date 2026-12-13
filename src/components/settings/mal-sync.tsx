"use client";

import { useActionState, useState } from "react";
import {
  syncToMal,
  type SyncFormState,
} from "@/app/(app)/settings/connections/actions";
import { FormError, SubmitButton } from "@/components/auth/submit-button";
import { Segmented } from "@/components/ui/segmented";
import type { ConflictPolicy, SyncStartResult } from "@/server/mal/sync";
import { SECONDARY } from "./sheet-button";

export interface SyncPreview {
  counts: {
    add: number;
    update: number;
    conflict: number;
    skipped: number;
    unchanged: number;
  };
  examples: { add: string[]; update: string[]; conflict: string[] };
}

type StartError = Extract<SyncStartResult, { ok: false }>["error"];
const ERROR: Record<StartError, string> = {
  busy: "A sync is already running. Its progress shows under Activity.",
  not_linked: "Link your MAL account again to sync.",
  unavailable:
    "The sync service isn't running right now. Try again in a minute.",
};

const INITIAL: SyncFormState = {};

function Bucket({
  label,
  count,
  titles,
}: {
  label: string;
  count: number;
  titles: string[];
}) {
  return (
    <div className="border-hairline border-t py-3 first:border-t-0">
      <p className="flex justify-between gap-4 text-sm">
        <span>{label}</span>
        <span className="font-medium tabular-nums">{count}</span>
      </p>
      {count > 0 && titles.length > 0 && (
        <p className="text-ink-subtle mt-1 text-xs">
          {titles.join(" · ")}
          {count > titles.length &&
            ` and ${String(count - titles.length)} more`}
        </p>
      )}
    </div>
  );
}

/** Sync to MAL (docs/plan/03): preview the diff, choose how conflicts go, then send. */
export function MalSync({
  preview,
  running,
}: {
  preview: SyncPreview | null;
  running: boolean;
}) {
  const [state, action, pending] = useActionState(syncToMal, INITIAL);
  const [policy, setPolicy] = useState<ConflictPolicy>("newer_wins");
  const counts = preview?.counts;
  const examples = preview?.examples ?? { add: [], update: [], conflict: [] };
  const toSend = counts
    ? counts.add +
      counts.update +
      (policy === "local_wins" ? counts.conflict : 0)
    : 0;
  return (
    <section aria-label="Sync to MyAnimeList" className="grid gap-4">
      <p className="text-ink-muted text-sm">
        Sends your list to MAL. You see what would change first. Titles only on
        MAL are left alone, and nothing on MAL is ever deleted.
      </p>
      <form action={action}>
        <input type="hidden" name="phase" value="preview" />
        <button
          type="submit"
          disabled={running || pending}
          className={SECONDARY}
        >
          {preview ? "Preview again" : "Preview changes"}
        </button>
      </form>
      {counts && (
        <div className="grid gap-4">
          <div className="bg-surface-1 rounded-md px-4">
            <Bucket
              label="To add on MAL"
              count={counts.add}
              titles={preview.examples.add}
            />
            <Bucket
              label="To update on MAL"
              count={counts.update}
              titles={examples.update}
            />
            <Bucket
              label="Conflicts: changed on MAL more recently"
              count={counts.conflict}
              titles={examples.conflict}
            />
            <Bucket
              label="Skipped: custom titles or no MAL ID"
              count={counts.skipped}
              titles={[]}
            />
            <Bucket
              label="Already the same"
              count={counts.unchanged}
              titles={[]}
            />
          </div>
          {counts.conflict > 0 && (
            <div className="grid gap-2">
              <span className="text-sm font-medium">For conflicts</span>
              <Segmented
                label="For conflicts"
                items={[
                  { id: "newer_wins", label: "Newer change wins" },
                  { id: "local_wins", label: "My list wins" },
                ]}
                value={policy}
                onValueChange={(id) => {
                  setPolicy(id === "local_wins" ? "local_wins" : "newer_wins");
                }}
              />
              <p className="text-ink-subtle text-xs">
                {policy === "newer_wins"
                  ? "Conflicting titles keep MAL's newer values."
                  : "Conflicting titles are overwritten on MAL with your list's values."}
              </p>
            </div>
          )}
          {toSend > 0 ? (
            <form action={action} className="w-fit">
              <input type="hidden" name="phase" value="apply" />
              <input type="hidden" name="policy" value={policy} />
              <SubmitButton pending={pending || running}>
                Sync {toSend} {toSend === 1 ? "change" : "changes"}
              </SubmitButton>
            </form>
          ) : (
            <p className="text-sm">
              Nothing to send: MAL already matches your list.
            </p>
          )}
        </div>
      )}
      {state.result && !state.result.ok && (
        <FormError message={ERROR[state.result.error]} />
      )}
    </section>
  );
}
