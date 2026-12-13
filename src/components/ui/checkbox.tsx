"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { cx } from "./cx";
import { CheckIcon, DashIcon } from "./icons";

/** Bulk selection and form options. `indeterminate` shows "some rows". Without visible `children`, pass `aria-label`. */
export function Checkbox({
  checked,
  indeterminate = false,
  onCheckedChange,
  disabled,
  children,
  "aria-label": ariaLabel,
}: {
  checked: boolean;
  indeterminate?: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  children?: ReactNode;
  "aria-label"?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    <label
      className={cx(
        "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 text-sm",
        disabled ? "text-ink-tertiary" : "text-ink cursor-pointer",
      )}
    >
      <span className="relative inline-flex size-5">
        <input
          ref={ref}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          aria-label={ariaLabel}
          onChange={(e) => {
            onCheckedChange(e.target.checked);
          }}
          className="peer border-border-control checked:bg-ink indeterminate:bg-ink size-5 appearance-none rounded-xs border"
        />
        <CheckIcon className="text-canvas pointer-events-none absolute inset-0 hidden size-5 p-0.5 peer-checked:block peer-indeterminate:hidden" />
        <DashIcon className="text-canvas pointer-events-none absolute inset-0 hidden size-5 p-0.5 peer-indeterminate:block" />
      </span>
      {children}
    </label>
  );
}
