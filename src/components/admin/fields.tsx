import {
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  useId,
} from "react";
import { cx } from "@/components/ui/cx";
import { AlertIcon } from "@/components/ui/icons";

// Admin form controls beside ui/text-field.tsx: the same text-input look, label above, hint or error below.

const CONTROL = "bg-surface-1 text-ink w-full rounded-md border px-3 text-base";
const border = (error?: string) =>
  error
    ? "border-danger shadow-[inset_0_0_0_1px_var(--color-danger)]"
    : "border-border-control";

function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  const note = error ?? hint;
  return (
    <div className="grid content-start gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {note && (
        <p
          id={`${id}-note`}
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

export function SelectField({
  label,
  hint,
  error,
  options,
  ...select
}: SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  name: string;
  hint?: string;
  error?: string;
  options: { value: string; label: string }[];
}) {
  const id = useId();
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <select
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={(error ?? hint) ? `${id}-note` : undefined}
        className={cx(CONTROL, "h-11", border(error))}
        {...select}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function TextAreaField({
  label,
  hint,
  error,
  ...area
}: TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label: string;
  name: string;
  hint?: string;
  error?: string;
}) {
  const id = useId();
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <textarea
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={(error ?? hint) ? `${id}-note` : undefined}
        className={cx(
          CONTROL,
          "min-h-24 py-2.5 leading-relaxed",
          border(error),
        )}
        {...area}
      />
    </Field>
  );
}

/** A titled group of fields (DESIGN.md "Admin": Titles · Release · Counts · …). */
export function FieldGroup({
  title,
  children,
  className,
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <fieldset className={cx("grid gap-4", className)}>
      <legend className="mb-2 text-base font-semibold tracking-tight">
        {title}
      </legend>
      {children}
    </fieldset>
  );
}
