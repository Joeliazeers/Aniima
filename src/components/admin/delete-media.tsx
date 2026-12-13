"use client";

import { useActionState, useState } from "react";
import { deleteMedia, type DeleteMediaState } from "@/app/(app)/admin/actions";
import { FormError } from "@/components/auth/submit-button";

const SECONDARY =
  "bg-surface-1 border-border-control hover:bg-surface-2 inline-flex h-11 items-center rounded-md border px-3.5 text-sm font-medium";

/** The media form's danger zone: confirm once (DESIGN.md button-danger). A listed title is refused. */
export function DeleteMedia({
  id,
  title,
  listed,
}: {
  id: number;
  title: string;
  listed: number;
}) {
  const [confirming, setConfirming] = useState(false);
  const [state, action, pending] = useActionState<DeleteMediaState, FormData>(
    deleteMedia,
    undefined,
  );
  const blocked = state?.listed ?? listed;
  return (
    <section
      aria-label="Delete"
      className="border-hairline grid max-w-3xl gap-3 border-t pt-6"
    >
      <h2 className="text-base font-semibold tracking-tight">Delete</h2>
      {blocked > 0 ? (
        <p className="text-ink-muted text-sm">
          {blocked === 1 ? "1 list holds" : `${String(blocked)} lists hold`}{" "}
          this title, so it can&rsquo;t be deleted.
        </p>
      ) : !confirming ? (
        <button
          type="button"
          onClick={() => {
            setConfirming(true);
          }}
          className={`${SECONDARY} text-danger w-fit`}
        >
          Delete title…
        </button>
      ) : (
        <form
          action={action}
          role="group"
          aria-label="Confirm delete"
          className="grid gap-3"
        >
          <input type="hidden" name="id" value={id} />
          <p className="text-sm">
            Delete {title} for good? Its external IDs, tags and relations go
            with it; the next refresh won&rsquo;t bring it back unless a
            provider sends it again.
          </p>
          {state?.gone && <FormError message="This title no longer exists." />}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setConfirming(false);
              }}
              className={SECONDARY}
            >
              Keep it
            </button>
            <button
              type="submit"
              aria-busy={pending || undefined}
              className="bg-danger-fill text-on-primary inline-flex h-11 items-center rounded-md px-3.5 text-sm font-medium aria-busy:cursor-progress"
            >
              Delete title
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
