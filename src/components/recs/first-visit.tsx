"use client";

import { useState, useTransition } from "react";
import { generateAllAction } from "@/app/(app)/discover/actions";
import { SparklesIcon, SpinnerIcon } from "@/components/ui/icons";

/** DESIGN.md "First visit": one empty state, one action that generates all four sections. */
export function FirstVisit() {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string>();
  return (
    <div className="mt-6 flex flex-col items-center px-6 py-12 text-center">
      <SparklesIcon className="text-ink-subtle size-12" />
      <h2 className="mt-4 text-lg font-semibold">
        Picks that explain themselves
      </h2>
      <p className="text-ink-muted mt-2 max-w-md">
        New anime and manga chosen from your list, plus old favorites worth
        another go. Every pick says why.
      </p>
      <button
        type="button"
        aria-busy={pending}
        onClick={() => {
          if (pending) return;
          setMessage(undefined);
          startTransition(async () => {
            try {
              if (!(await generateAllAction()))
                setMessage(
                  "No picks match your list and preferences yet. Add a few titles or loosen your preferences, then try again.",
                );
            } catch {
              setMessage(
                "Couldn't generate. Check your connection and try again.",
              );
            }
          });
        }}
        className="bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-pressed mt-6 inline-flex h-11 items-center gap-2 rounded-md px-5 text-sm font-medium transition-colors duration-120 ease-out motion-reduce:transition-none"
      >
        {pending && <SpinnerIcon className="size-4 motion-safe:animate-spin" />}
        {pending ? "Generating…" : "Generate my recommendations"}
      </button>
      <p
        role="status"
        className="text-ink-muted mt-3 max-w-md text-sm empty:hidden"
      >
        {message}
      </p>
    </div>
  );
}
