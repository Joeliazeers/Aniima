"use client";

import { useActionState } from "react";
import {
  importFromMal,
  type ImportFormState,
} from "@/app/(app)/settings/connections/actions";
import {
  FormError,
  SubmitButton,
  useKeepInputSubmit,
} from "@/components/auth/submit-button";
import { CheckIcon } from "@/components/ui/icons";
import { TextField } from "@/components/ui/text-field";
import type { StartResult } from "@/server/mal/import";

type StartError = Extract<StartResult, { ok: false }>["error"];

const ERROR: Partial<Record<StartError, string>> = {
  busy: "An import is already running. Its progress shows under Activity.",
  bad_username: "That isn't an AniList username (2–20 letters, digits or _).",
  unavailable:
    "The import service isn't running right now. Try again in a minute.",
};

const INITIAL: ImportFormState = {};

/** Import from AniList (docs/plan/03): a public username, both anime and manga lists. */
export function AnilistImport() {
  const [state, action, pending] = useActionState(importFromMal, INITIAL);
  const submit = useKeepInputSubmit(action);
  const result = state.result;
  return (
    <section aria-label="Import from AniList" className="grid gap-4">
      <p className="text-ink-muted text-sm">
        Titles you don&apos;t have yet are added. For titles already on your
        list, the newer change wins. Reads both your anime and manga list.
      </p>
      <form onSubmit={submit} className="grid gap-4">
        <input type="hidden" name="source" value="anilist" />
        <TextField
          label="AniList username"
          name="username"
          required
          autoCapitalize="none"
          spellCheck={false}
          pattern="[A-Za-z0-9_]{2,20}"
          hint="Your lists must be public on AniList."
        />
        {result &&
          (result.ok ? (
            <p role="status" className="flex items-start gap-2 text-sm">
              <CheckIcon className="text-semantic-success mt-0.5 size-4 shrink-0" />
              Import started. It runs in the background; close this to follow it
              under Activity.
            </p>
          ) : (
            <FormError
              message={ERROR[result.error] ?? "The import could not start."}
            />
          ))}
        <div className="w-fit">
          <SubmitButton pending={pending}>Import</SubmitButton>
        </div>
      </form>
    </section>
  );
}
