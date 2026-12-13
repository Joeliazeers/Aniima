import { type InputHTMLAttributes, type ReactNode, useId } from "react";
import { cx } from "./cx";
import { AlertIcon } from "./icons";

interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  name: string;
  /** Shown under the field until an error replaces it. */
  hint?: string;
  error?: string;
  /** A control inside the field's right edge (e.g. show password). */
  trailing?: ReactNode;
}

/** DESIGN.md text-input / text-input-error: visible label above, hint or error below. */
export function TextField({
  label,
  name,
  hint,
  error,
  trailing,
  ...input
}: TextFieldProps) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error ?? hint;
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          name={name}
          aria-invalid={error ? true : undefined}
          aria-describedby={note ? noteId : undefined}
          className={cx(
            "bg-surface-1 text-ink h-11 w-full rounded-md px-3 text-base",
            // The error border is 2px; its inset shadow keeps the text from shifting a pixel.
            error
              ? "border-danger border shadow-[inset_0_0_0_1px_var(--color-danger)]"
              : "border-border-control border",
            trailing !== undefined && "pr-12",
          )}
          {...input}
        />
        {trailing}
      </div>
      {note && (
        <p
          id={noteId}
          className={cx(
            "flex items-start gap-1.5 text-xs",
            error ? "text-danger" : "text-ink-subtle",
          )}
        >
          {error && <AlertIcon className="mt-px size-3.5 shrink-0" />}
          {note}
        </p>
      )}
    </div>
  );
}
