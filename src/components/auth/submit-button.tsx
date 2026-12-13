import { useTransition, type ReactNode, type SubmitEvent } from "react";
import { AlertIcon, SpinnerIcon } from "@/components/ui/icons";

/**
 * `onSubmit` for a `useActionState` form. A `<form action>` is reset by React after every run, even one that
 * returns field errors, which wipes what the user typed; this submits the same FormData without the reset.
 */
export function useKeepInputSubmit(action: (data: FormData) => void) {
  const [, startTransition] = useTransition();
  return (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => {
      action(data);
    });
  };
}

/** DESIGN.md button-primary, full width, with its pending state (spinner + aria-busy, ignores presses). */
export function SubmitButton({
  pending,
  children,
}: {
  pending: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="submit"
      aria-busy={pending || undefined}
      className="bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-pressed inline-flex h-11 w-full items-center justify-center gap-2 rounded-md px-3.5 text-sm font-medium transition-colors duration-120 ease-out motion-reduce:transition-none aria-busy:cursor-progress"
    >
      {pending && (
        <SpinnerIcon className="size-4 animate-spin motion-reduce:animate-none" />
      )}
      {children}
    </button>
  );
}

/** The form-level error (wrong password, rate limit, offline), announced when it appears. */
export function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-danger flex items-start gap-1.5 text-sm">
      <AlertIcon className="mt-0.5 size-4 shrink-0" />
      {message}
    </p>
  );
}
