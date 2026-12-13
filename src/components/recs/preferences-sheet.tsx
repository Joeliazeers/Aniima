"use client";

import { useState, useTransition } from "react";
import { savePreferencesAction } from "@/app/(app)/discover/actions";
import { useListFeedback } from "@/components/list/list-feedback";
import { FORMAT_LABEL } from "@/components/media/labels";
import { Checkbox } from "@/components/ui/checkbox";
import { Sheet } from "@/components/ui/sheet";
import { Slider } from "@/components/ui/slider";
import type { GenreChip } from "@/server/catalog/browse-service";
import { FORMATS, type Format } from "@/server/catalog/browse-query";
import type { RecPreferences } from "@/server/recs/service";
import { GenreChips } from "./genre-chips";

const SCORE = { min: 0, max: 10, step: 0.5, page: 1 };
const toggle = <T,>(list: readonly T[], item: T) =>
  list.includes(item) ? list.filter((x) => x !== item) : [...list, item];

/** "Preferences" on /discover (plan 05): opens the sheet; saving never resets a cooldown. */
export function PreferencesButton({
  initial,
  genres,
}: {
  initial: RecPreferences;
  genres: GenreChip[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
        }}
        className="bg-surface-1 border-border-control hover:bg-surface-2 h-11 rounded-md border px-3.5 text-sm font-medium"
      >
        Preferences
      </button>
      {open && (
        <PreferencesSheet
          initial={initial}
          genres={genres}
          onClose={() => {
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

function PreferencesSheet({
  initial,
  genres,
  onClose,
}: {
  initial: RecPreferences;
  genres: GenreChip[];
  onClose: () => void;
}) {
  const { notice } = useListFeedback();
  const [draft, setDraft] = useState(initial);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const shown = draft.includeNsfw ? genres : genres.filter((g) => !g.nsfw);

  const edit = (patch: Partial<RecPreferences>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setConfirming(false);
    setError(undefined);
  };
  const requestClose = () => {
    if (dirty && !confirming) setConfirming(true);
    else onClose();
  };
  const save = () => {
    if (pending) return;
    startTransition(async () => {
      try {
        const result = await savePreferencesAction(draft);
        if (!result.ok) {
          setError("A genre can't be both included and excluded.");
          return;
        }
        onClose();
        notice("Preferences saved. They apply to your next generate.");
      } catch {
        setError("Couldn't save. Check your connection and try again.");
      }
    });
  };

  return (
    <Sheet
      title="Recommendation preferences"
      closeLabel="Close preferences"
      onRequestClose={requestClose}
      onSubmit={save}
      footer={
        confirming ? (
          <>
            <p role="alert" className="flex-1 text-sm">
              Discard your changes?
            </p>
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
          <>
            <p
              role={error ? "alert" : undefined}
              className={`flex-1 text-xs ${error ? "text-danger" : "text-ink-subtle"}`}
            >
              {error ?? "Applies to your next generate."}
            </p>
            <button
              type="submit"
              aria-busy={pending}
              className="bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-pressed h-11 rounded-md px-5 text-sm font-medium transition-colors duration-120 ease-out motion-reduce:transition-none"
            >
              {pending ? "Saving…" : "Save"}
            </button>
          </>
        )
      }
    >
      <div className="grid gap-8">
        <fieldset className="grid gap-3">
          <legend className="mb-1 text-base font-semibold">
            Genres to include
          </legend>
          <p className="text-ink-subtle text-xs">
            New picks match at least one. None selected means any genre.
          </p>
          <GenreChips
            genres={shown}
            selected={draft.includeGenreIds}
            onToggle={(id) => {
              edit({
                includeGenreIds: toggle(draft.includeGenreIds, id),
                excludeGenreIds: draft.excludeGenreIds.filter((x) => x !== id),
              });
            }}
          />
        </fieldset>

        <div className="grid gap-1">
          <Slider
            label="Minimum rating"
            min={SCORE.min}
            max={SCORE.max}
            step={SCORE.step}
            pageStep={SCORE.page}
            value={draft.minScore}
            valueText={(v) => `${v.toFixed(1)} and up`}
            onValueChange={(minScore) => {
              edit({ minScore });
            }}
          />
          <p className="text-ink-subtle text-xs">
            New picks use the MAL score. Rewatch and reread picks use your own
            score when you gave one.
          </p>
        </div>

        <fieldset className="grid gap-2">
          <legend className="mb-1 text-base font-semibold">Formats</legend>
          <p className="text-ink-subtle text-xs">None checked means all.</p>
          {(["anime", "manga"] as const).map((kind) => (
            <div key={kind} role="group" aria-label={`${kind} formats`}>
              <h3 className="text-ink-muted text-sm font-medium capitalize">
                {kind}
              </h3>
              <div className="grid grid-cols-2 gap-x-4">
                {FORMATS[kind].map((f: Format) => (
                  <Checkbox
                    key={f}
                    checked={draft.formats.includes(f)}
                    onCheckedChange={() => {
                      edit({ formats: toggle(draft.formats, f) });
                    }}
                  >
                    <span className="flex-1">{FORMAT_LABEL[f] ?? f}</span>
                  </Checkbox>
                ))}
              </div>
            </div>
          ))}
        </fieldset>

        <fieldset className="grid gap-1">
          <legend className="mb-1 text-base font-semibold">Adult titles</legend>
          <Checkbox
            checked={draft.includeNsfw}
            onCheckedChange={(includeNsfw) => {
              const nsfw = new Set(
                genres.filter((g) => g.nsfw).map((g) => g.id),
              );
              // Hidden NSFW genres can't stay selected where nobody can see them.
              edit(
                includeNsfw
                  ? { includeNsfw }
                  : {
                      includeNsfw,
                      includeGenreIds: draft.includeGenreIds.filter(
                        (id) => !nsfw.has(id),
                      ),
                    },
              );
            }}
          >
            <span className="flex-1">Include adult (18+) titles</span>
          </Checkbox>
        </fieldset>

        <details className="group">
          <summary className="text-link min-h-11 cursor-pointer content-center text-sm font-medium">
            Advanced: genres to exclude
            {draft.excludeGenreIds.length > 0 &&
              ` (${String(draft.excludeGenreIds.length)})`}
          </summary>
          <div className="mt-3 grid gap-3">
            <p className="text-ink-subtle text-xs">
              Never recommended, in any section.
            </p>
            <GenreChips
              genres={genres}
              selected={draft.excludeGenreIds}
              onToggle={(id) => {
                edit({
                  excludeGenreIds: toggle(draft.excludeGenreIds, id),
                  includeGenreIds: draft.includeGenreIds.filter(
                    (x) => x !== id,
                  ),
                });
              }}
            />
          </div>
        </details>
      </div>
    </Sheet>
  );
}
