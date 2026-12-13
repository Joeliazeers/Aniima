"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import {
  fetchQuickAdd,
  type QuickAddFormState,
} from "@/app/(app)/admin/actions";
import {
  FormError,
  SubmitButton,
  useKeepInputSubmit,
} from "@/components/auth/submit-button";
import { Segmented } from "@/components/ui/segmented";
import { TextField } from "@/components/ui/text-field";
import {
  parseMediaRef,
  type MediaRef,
  type RefKind,
  type RefProvider,
} from "@/server/admin/media-ref";
import { mediaPath } from "@/server/catalog/media-path";

// Quick add, step 1 (DESIGN.md "Admin"): a pasted URL sets provider and kind; a bare ID uses the controls.

const PROVIDERS = [
  { id: "anilist", label: "AniList" },
  { id: "mal", label: "MAL" },
];
const KINDS = [
  { id: "anime", label: "Anime" },
  { id: "manga", label: "Manga" },
];

const MESSAGES = {
  unreadable:
    "That isn't an AniList or MyAnimeList link to a title, or a numeric ID.",
  busy: "A fetch is still running. Wait for it, then try again.",
  unavailable:
    "The worker can't be reached, so nothing was fetched. Is it running?",
} as const;

export function QuickAddForm({ last }: { last: MediaRef | null }) {
  const [state, action, pending] = useActionState<QuickAddFormState, FormData>(
    fetchQuickAdd,
    undefined,
  );
  const submit = useKeepInputSubmit(action);
  const [provider, setProvider] = useState<RefProvider>(
    last?.provider ?? "anilist",
  );
  const [kind, setKind] = useState<RefKind>(last?.kind ?? "anime");
  const result = state?.result;
  const error =
    result && !result.ok && result.error !== "exists" ? result.error : null;

  return (
    <form onSubmit={submit} className="grid max-w-xl gap-4">
      <TextField
        label="MAL or AniList URL or ID"
        name="ref"
        required
        autoComplete="off"
        spellCheck={false}
        defaultValue={last ? String(last.id) : undefined}
        placeholder="https://anilist.co/anime/171018"
        hint="A link sets where it's from and the kind; a bare ID uses the choices below."
        error={error === "unreadable" ? MESSAGES.unreadable : undefined}
        onChange={(e) => {
          // Only a URL carries provider and kind; a bare ID keeps the current choices.
          const ref = parseMediaRef(e.target.value, { provider, kind });
          if (ref && !/^\d+$/.test(e.target.value.trim())) {
            setProvider(ref.provider);
            setKind(ref.kind);
          }
        }}
      />
      <div className="flex flex-wrap gap-3">
        <Segmented
          label="From"
          items={PROVIDERS}
          value={provider}
          onValueChange={(id) => {
            setProvider(id as RefProvider);
          }}
        />
        <Segmented
          label="Kind"
          items={KINDS}
          value={kind}
          onValueChange={(id) => {
            setKind(id as RefKind);
          }}
        />
        <input type="hidden" name="provider" value={provider} />
        <input type="hidden" name="kind" value={kind} />
      </div>
      {result && !result.ok && result.error === "exists" && (
        <p role="status" className="text-sm">
          #{result.media.id} {result.media.title} is already in the catalog.{" "}
          <Link
            href={`/admin/media/${String(result.media.id)}`}
            className="text-link underline underline-offset-4"
          >
            Edit it
          </Link>
          {" · "}
          <Link
            href={mediaPath({ ...result.media, slug: null })}
            className="text-link underline underline-offset-4"
          >
            Open it
          </Link>
        </p>
      )}
      {error && error !== "unreadable" && (
        <FormError message={MESSAGES[error]} />
      )}
      <div className="sm:w-40">
        <SubmitButton pending={pending}>Fetch</SubmitButton>
      </div>
    </form>
  );
}
