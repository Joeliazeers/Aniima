"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { cx } from "./cx";
import { CheckIcon } from "./icons";
import { onRovingKeyDown } from "./roving";

// Space left of a chip scrolled into view, so the previous one peeks out.
const SCROLL_MARGIN = 16;

type ChipProps = {
  selected: boolean;
  onSelect: () => void;
  count?: number;
  children: string;
  // Single-choice chips are radios in a `ChipChoice`; multi-choice chips toggle.
  role?: "radio";
};

/** A pill for one filter. Multi: toggles (`aria-pressed`) and gains a check. */
export function Chip({ selected, onSelect, count, children, role }: ChipProps) {
  const radio = role === "radio";
  return (
    <button
      type="button"
      title={children}
      onClick={onSelect}
      {...(radio
        ? {
            role: "radio",
            "aria-checked": selected,
            tabIndex: selected ? 0 : -1,
            "data-roving": "",
          }
        : { "aria-pressed": selected })}
      className="group inline-flex min-h-11 shrink-0 items-center"
    >
      <span
        className={cx(
          "border-border-control inline-flex h-8 max-w-56 items-center gap-1.5 rounded-xs border px-3 text-sm transition-colors duration-120 ease-out motion-reduce:transition-none",
          selected
            ? "bg-surface-3 text-ink"
            : "text-ink-muted group-hover:bg-surface-2",
        )}
      >
        {selected && <CheckIcon className="size-4 shrink-0" />}
        <span className="truncate">{children}</span>
        {count !== undefined && (
          <span className="text-xs tabular-nums">{count}</span>
        )}
      </span>
    </button>
  );
}

/** Multi-choice filter chips under a visible heading. */
export function ChipGroup({
  heading,
  children,
}: {
  heading: string;
  children: ReactNode;
}) {
  return (
    <div role="group" aria-label={heading}>
      <h3 className="text-ink-muted mb-1 text-sm font-medium">{heading}</h3>
      <div className="flex flex-wrap gap-x-2">{children}</div>
    </div>
  );
}

export type ChoiceItem = { id: string; label: string; count?: number };

/** Single-choice chips (list status): exactly one is always selected; scrolls sideways on phones. */
export function ChipChoice({
  items,
  value,
  onValueChange,
  label,
}: {
  items: ChoiceItem[];
  value: string;
  onValueChange: (id: string) => void;
  label: string;
}) {
  const row = useRef<HTMLDivElement>(null);
  // Scroll the row, never the page, so the selected chip is visible.
  useEffect(() => {
    const chip = row.current?.querySelector<HTMLElement>("[aria-checked=true]");
    if (!row.current || !chip) return;
    const { offsetLeft, offsetWidth } = chip;
    const { scrollLeft, clientWidth } = row.current;
    if (
      offsetLeft < scrollLeft ||
      offsetLeft + offsetWidth > scrollLeft + clientWidth
    )
      row.current.scrollLeft = offsetLeft - SCROLL_MARGIN;
  }, [value]);
  return (
    <div
      ref={row}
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
      className="relative flex gap-x-2 overflow-x-auto [mask-image:linear-gradient(to_right,black_calc(100%-2rem),transparent)] md:[mask-image:none]"
    >
      {items.map((item) => (
        <Chip
          key={item.id}
          role="radio"
          selected={item.id === value}
          count={item.count}
          onSelect={() => {
            onValueChange(item.id);
          }}
        >
          {item.label}
        </Chip>
      ))}
    </div>
  );
}
