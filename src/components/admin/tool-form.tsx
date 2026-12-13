"use client";

import { useActionState, type ReactNode } from "react";
import type { ToolState } from "@/app/(app)/admin/actions";
import { SpinnerIcon } from "@/components/ui/icons";

/**
 * One admin button (run a job, merge, promote) as a form: hidden fields, an optional confirm, and the
 * action's answer under it. The action does the guarding; this only shows its result.
 */
export function ToolForm({
  action,
  hidden,
  label,
  confirm,
  children,
}: {
  action: (previous: ToolState, form: FormData) => Promise<ToolState>;
  hidden: Record<string, string | number>;
  label: string;
  confirm?: string;
  children?: ReactNode;
}) {
  const [state, run, pending] = useActionState(action, undefined);
  return (
    <form
      action={run}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
      className="flex flex-wrap items-center gap-3"
    >
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {children}
      <button
        type="submit"
        aria-busy={pending || undefined}
        className="bg-surface-1 border-border-control hover:bg-surface-2 inline-flex h-11 items-center gap-2 rounded-md border px-3.5 text-sm font-medium aria-busy:cursor-progress"
      >
        {pending && (
          <SpinnerIcon className="size-4 animate-spin motion-reduce:animate-none" />
        )}
        {label}
      </button>
      {state && (
        <p
          role={state.ok ? "status" : "alert"}
          className={
            state.ok ? "text-ink-muted text-sm" : "text-danger text-sm"
          }
        >
          {state.message}
        </p>
      )}
    </form>
  );
}
