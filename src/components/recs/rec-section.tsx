"use client";

import { useId, useState, useTransition, type ReactNode } from "react";
import { generateSectionAction } from "@/app/(app)/discover/actions";
import type { RecSection as Section } from "@/server/recs/service";
import { CooldownButton } from "./cooldown-button";
import { REC_GRID } from "./shared";

const SKELETON_CARDS = 10;

/** One /discover section: heading, its cooldown button, and the grid (skeleton cards while generating). */
export function RecSection({
  section,
  heading,
  emptyMessage,
  nextAvailableAt,
  waitingAtRender,
  timeZone,
  cooldownHours,
  children,
}: {
  section: Section;
  heading: string;
  /** Said when a generate finds nothing to pick. */
  emptyMessage: string;
  nextAvailableAt: string | null;
  waitingAtRender: boolean;
  timeZone: string;
  cooldownHours: number;
  children: ReactNode;
}) {
  const id = useId();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string>();
  const generate = () => {
    setMessage(undefined);
    startTransition(async () => {
      try {
        const result = await generateSectionAction({ section });
        if (!result.ok)
          setMessage(
            result.error === "empty"
              ? emptyMessage
              : "These picks are still cooling down.",
          );
      } catch {
        setMessage("Couldn't generate. Check your connection and try again.");
      }
    });
  };
  return (
    <section aria-labelledby={id} className="mt-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={id} className="text-xl font-semibold tracking-tight">
          {heading}
        </h2>
        <CooldownButton
          nextAvailableAt={nextAvailableAt}
          waitingAtRender={waitingAtRender}
          pending={pending}
          onGenerate={generate}
          timeZone={timeZone}
          cooldownHours={cooldownHours}
        />
      </div>
      <p role="status" className="text-ink-muted mt-2 text-sm empty:hidden">
        {message}
      </p>
      <div className="mt-4" aria-busy={pending}>
        {pending ? <RecSkeleton /> : children}
      </div>
    </section>
  );
}

export function RecSkeleton() {
  return (
    <ul aria-hidden className={REC_GRID}>
      {Array.from({ length: SKELETON_CARDS }, (_, i) => (
        <li key={i}>
          <div className="bg-surface-2 aspect-[2/3] rounded-sm motion-safe:animate-pulse" />
          <div className="bg-surface-2 mt-2 h-4 w-4/5 rounded-xs motion-safe:animate-pulse" />
          <div className="bg-surface-2 mt-1 h-3 w-2/5 rounded-xs motion-safe:animate-pulse" />
          <div className="bg-surface-2 mt-2 h-3 w-3/5 rounded-xs motion-safe:animate-pulse" />
        </li>
      ))}
    </ul>
  );
}
