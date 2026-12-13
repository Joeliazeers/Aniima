"use client";

import { useActionState, useState, useTransition } from "react";
import { saveMedia, type MediaFormState } from "@/app/(app)/admin/actions";
import { FormError, SubmitButton } from "@/components/auth/submit-button";
import { GenreChips } from "@/components/recs/genre-chips";
import { Checkbox } from "@/components/ui/checkbox";
import { Segmented } from "@/components/ui/segmented";
import { TextField } from "@/components/ui/text-field";
import type { MediaField } from "@/server/admin/media/input";
import type { GenreChip } from "@/server/catalog/browse-service";
import { FieldGroup, TextAreaField } from "./fields";
import {
  ImageFields,
  type MediaFormValues,
  ReleaseFields,
  str,
} from "./media-form-sections";

// Admin → Media form (DESIGN.md "Admin"): create and edit share it; kind is fixed once the title exists.

const ERROR = {
  not_found: "This title no longer exists.",
  unknown_genre: "A chosen genre no longer exists. Reload the page.",
  kind_changed: "The kind can't change after a title exists.",
} as const;

export function MediaForm({
  initial,
  genres,
}: {
  initial: MediaFormValues;
  genres: GenreChip[];
}) {
  const [state, action, pending] = useActionState<MediaFormState, FormData>(
    saveMedia,
    undefined,
  );
  const [kind, setKind] = useState(initial.kind);
  const [genreIds, setGenreIds] = useState(initial.genreIds);
  const [nsfw, setNsfw] = useState(initial.isNsfw);
  // onSubmit, not the form's `action`: React resets an action form, which would wipe the edits on an error.
  const [, startTransition] = useTransition();
  const err = (field: MediaField) => state?.fieldErrors?.[field];
  const result = state?.result;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => {
          action(data);
        });
      }}
      className="grid max-w-3xl gap-10"
      noValidate
    >
      {initial.id !== undefined && (
        <input type="hidden" name="id" value={initial.id} />
      )}
      <input type="hidden" name="kind" value={kind} />
      <FieldGroup title="Titles">
        {initial.id === undefined ? (
          <Segmented
            label="Kind"
            items={[
              { id: "anime", label: "Anime" },
              { id: "manga", label: "Manga" },
            ]}
            value={kind}
            onValueChange={(id) => {
              setKind(id as "anime" | "manga");
            }}
          />
        ) : null}
        <TextField
          label="Romaji title"
          name="titleRomaji"
          required
          defaultValue={initial.titleRomaji}
          error={err("titleRomaji")}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="English title"
            name="titleEnglish"
            defaultValue={str(initial.titleEnglish)}
            error={err("titleEnglish")}
          />
          <TextField
            label="Native title"
            name="titleNative"
            lang="ja"
            defaultValue={str(initial.titleNative)}
            error={err("titleNative")}
          />
        </div>
        <TextAreaField
          label="Other titles"
          name="synonyms"
          hint="One per line."
          defaultValue={initial.synonyms.join("\n")}
          error={err("synonyms")}
        />
      </FieldGroup>

      <ReleaseFields initial={initial} kind={kind} err={err} />
      <FieldGroup title="Genres">
        {genreIds.map((id) => (
          <input key={id} type="hidden" name="genreIds" value={id} />
        ))}
        <GenreChips
          genres={genres}
          selected={genreIds}
          onToggle={(id) => {
            setGenreIds((ids) =>
              ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id],
            );
          }}
        />
      </FieldGroup>

      <FieldGroup title="Synopsis">
        <TextAreaField
          label="Synopsis"
          name="synopsis"
          rows={8}
          hint="Line breaks are kept, and so are <i> and <b>."
          defaultValue={str(initial.synopsis)}
          error={err("synopsis")}
        />
      </FieldGroup>

      <ImageFields initial={initial} err={err} />
      <FieldGroup title="Flags">
        {nsfw && <input type="hidden" name="isNsfw" value="on" />}
        <Checkbox checked={nsfw} onCheckedChange={setNsfw}>
          NSFW (hidden unless a user opts in)
        </Checkbox>
      </FieldGroup>

      <div className="grid gap-3">
        {result && !result.ok && <FormError message={ERROR[result.error]} />}
        {state?.fieldErrors && (
          <FormError message="Some fields need a fix: see the messages above." />
        )}
        {result?.ok && (
          <p role="status" className="text-semantic-success text-sm">
            {"Saved. Browse and the title’s page show it now."}
          </p>
        )}
        <div className="sm:w-48">
          <SubmitButton pending={pending}>
            {initial.id === undefined ? "Create title" : "Save changes"}
          </SubmitButton>
        </div>
      </div>
    </form>
  );
}
