"use client";

import { useId } from "react";
import { cx } from "./cx";
import { CheckIcon } from "./icons";

/**
 * An on/off setting that applies at once. The caller flips it back if the save fails. With `labelledBy` the
 * label lives outside (a Settings row) and the switch shows only its track and On/Off.
 */
export function Switch({
  checked,
  onCheckedChange,
  label,
  labelledBy,
  disabled,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label?: string;
  labelledBy?: string;
  disabled?: boolean;
}) {
  const ownId = useId();
  const labelId = labelledBy ?? ownId;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelId}
      disabled={disabled}
      onClick={() => {
        onCheckedChange(!checked);
      }}
      className={cx(
        "inline-flex min-h-11 items-center gap-3 text-sm",
        disabled ? "text-ink-tertiary" : "text-ink",
      )}
    >
      {labelledBy === undefined && <span id={labelId}>{label}</span>}
      <span
        className={cx(
          "border-border-control relative h-6 w-11 shrink-0 rounded-full border transition-colors duration-120 ease-out motion-reduce:transition-none",
          checked && "bg-ink border-ink",
        )}
      >
        <span
          className={cx(
            "absolute top-0.5 grid size-5 place-items-center rounded-full transition-transform duration-120 ease-out motion-reduce:transition-none",
            checked
              ? "bg-canvas text-ink translate-x-5"
              : "bg-ink-subtle translate-x-0.5",
          )}
        >
          {checked && <CheckIcon className="size-3.5" />}
        </span>
      </span>
      <span aria-hidden className="text-ink-muted w-7">
        {checked ? "On" : "Off"}
      </span>
    </button>
  );
}
