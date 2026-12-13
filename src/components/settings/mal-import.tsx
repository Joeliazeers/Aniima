"use client";

import { useActionState, useState } from "react";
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
import { Segmented } from "@/components/ui/segmented";
import { TextField } from "@/components/ui/text-field";
import type { StartResult } from "@/server/mal/import";

type Source = "linked" | "username" | "xml";
type StartError = Extract<StartResult, { ok: false }>["error"];

const ERROR: Record<StartError, string> = {
  busy: "An import is already running. Its progress shows under Activity.",
  not_linked:
    "Link your MAL account first, or import by username or from an XML export.",
  bad_file: "That isn't a MyAnimeList XML export (.xml or .xml.gz).",
  bad_username: "That isn't a MAL username (2–16 letters, digits, _ or -).",
  empty: "That export has no entries.",
  too_large:
    "That export is over 20 MB once unzipped, or has over 30,000 entries.",
  unavailable:
    "The import service isn't running right now. Try again in a minute.",
};

const INITIAL: ImportFormState = {};

/** Import from MAL (docs/plan/03): linked account, a public username, or the XML export. */
export function MalImport({ linked }: { linked: boolean }) {
  const [source, setSource] = useState<Source>(linked ? "linked" : "username");
  const [state, action, pending] = useActionState(importFromMal, INITIAL);
  const submit = useKeepInputSubmit(action);
  const result = state.result;
  return (
    <section aria-label="Import from MyAnimeList" className="grid gap-4">
      <p className="text-ink-muted text-sm">
        Titles you don&apos;t have yet are added. For titles already on your
        list, the newer change wins; an XML export only adds titles, since it
        has no change times.
      </p>
      <Segmented
        label="Import from"
        items={[
          { id: "linked", label: "Account" },
          { id: "username", label: "Username" },
          { id: "xml", label: "XML file" },
        ]}
        value={source}
        onValueChange={(id) => {
          setSource(id as Source);
        }}
      />
      <form onSubmit={submit} className="grid gap-4" key={source}>
        <input type="hidden" name="source" value={source} />
        {source === "linked" && (
          <p className="text-sm">
            {linked
              ? "Reads both your anime and manga list from your linked account."
              : "Link your account in Settings first, or pick Username or XML file."}
          </p>
        )}
        {source === "username" && (
          <TextField
            label="MAL username"
            name="username"
            required
            autoCapitalize="none"
            spellCheck={false}
            pattern="[A-Za-z0-9_\-]{2,16}"
            hint="Their list must be public on MyAnimeList."
          />
        )}
        {source === "xml" && (
          <div className="grid gap-1.5">
            <label htmlFor="mal-xml" className="text-sm font-medium">
              Export file
            </label>
            <input
              id="mal-xml"
              name="file"
              type="file"
              required
              accept=".xml,.gz,application/xml,application/gzip"
              className="file:bg-surface-1 file:border-border-control file:text-ink text-sm file:mr-3 file:h-11 file:rounded-md file:border file:px-3.5 file:font-medium"
            />
            <p className="text-ink-subtle text-xs">
              From myanimelist.net → Profile → Export (anime or manga). The
              .xml.gz file works as is.
            </p>
          </div>
        )}
        {result &&
          (result.ok ? (
            <p role="status" className="flex items-start gap-2 text-sm">
              <CheckIcon className="text-semantic-success mt-0.5 size-4 shrink-0" />
              Import started. It runs in the background; close this to follow it
              under Activity.
            </p>
          ) : (
            <FormError message={ERROR[result.error]} />
          ))}
        <div className="w-fit">
          {source === "linked" && !linked ? null : (
            <SubmitButton pending={pending}>Import</SubmitButton>
          )}
        </div>
      </form>
    </section>
  );
}
