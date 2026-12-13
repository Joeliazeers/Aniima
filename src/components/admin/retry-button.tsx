"use client";

import { useFormStatus } from "react-dom";
import { SpinnerIcon } from "@/components/ui/icons";

/** Failed jobs → Retry: button-secondary with a pending spinner while the action runs. */
export function RetryButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      aria-busy={pending || undefined}
      aria-label={label}
      className="bg-surface-1 border-border-control hover:bg-surface-2 inline-flex h-11 items-center gap-2 rounded-md border px-3.5 text-sm font-medium aria-busy:cursor-progress"
    >
      {pending && (
        <SpinnerIcon className="size-4 animate-spin motion-reduce:animate-none" />
      )}
      Retry
    </button>
  );
}
