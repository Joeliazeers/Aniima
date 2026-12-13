"use client";

import type { ReactNode } from "react";
import { cx } from "./cx";
import { CheckIcon } from "./icons";
import { onRovingKeyDown } from "./roving";

export type SegmentItem = { id: string; label: string; icon?: ReactNode };

/**
 * One of 2–4 short options that change how the same content shows. Arrows move and select.
 * `labels="hidden"` (DESIGN.md: only for universal icons) keeps each label as aria-label and tooltip,
 * and marks the selected segment with an underline instead of the check.
 */
export function Segmented({
  items,
  value,
  onValueChange,
  label,
  labels = "visible",
}: {
  items: SegmentItem[];
  value: string;
  onValueChange: (id: string) => void;
  label: string;
  labels?: "visible" | "hidden";
}) {
  const iconOnly = labels === "hidden";
  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={(e) => {
        onRovingKeyDown(
          e,
          items.map((item) => item.id),
          value,
          onValueChange,
        );
      }}
      className="border-border-control flex w-fit overflow-hidden rounded-md border"
    >
      {items.map((item, i) => {
        const selected = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="radio"
            data-roving
            aria-checked={selected}
            aria-label={iconOnly ? item.label : undefined}
            title={iconOnly ? item.label : undefined}
            tabIndex={selected ? 0 : -1}
            onClick={() => {
              onValueChange(item.id);
            }}
            className={cx(
              "border-border-control inline-flex min-h-11 items-center gap-2 px-4 text-sm font-medium transition-colors duration-120 ease-out motion-reduce:transition-none",
              i > 0 && "border-l",
              iconOnly && "relative min-w-11 justify-center px-0",
              selected
                ? "bg-surface-3 text-ink"
                : "text-ink-muted hover:bg-surface-2",
            )}
          >
            {iconOnly ? (
              <>
                {item.icon}
                {selected && (
                  <span className="bg-ink absolute inset-x-2.5 bottom-1 h-0.5 rounded-full" />
                )}
              </>
            ) : (
              <>
                {selected ? <CheckIcon className="size-4" /> : item.icon}
                {item.label}
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
