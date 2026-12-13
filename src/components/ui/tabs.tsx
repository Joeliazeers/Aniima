"use client";

import { cx } from "./cx";
import { onRovingKeyDown } from "./roving";

export type TabItem = { id: string; label: string };

/** Switches a panel. 2–5 items; past that use `Segmented` or a select. Arrows move and activate. */
export function Tabs({
  items,
  value,
  onValueChange,
  label,
}: {
  items: TabItem[];
  value: string;
  onValueChange: (id: string) => void;
  label: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={(e) => {
        onRovingKeyDown(
          e,
          items.map((item) => item.id),
          value,
          onValueChange,
        );
      }}
      className="border-hairline flex border-b"
    >
      {items.map((item) => {
        const selected = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            data-roving
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => {
              onValueChange(item.id);
            }}
            className={cx(
              "-mb-px min-h-11 border-b-2 px-4 text-sm font-medium transition-colors duration-120 ease-out motion-reduce:transition-none",
              selected
                ? "border-ink text-ink"
                : "text-ink-subtle hover:bg-surface-2 border-transparent",
            )}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
