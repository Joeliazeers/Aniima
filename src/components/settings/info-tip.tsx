"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { InfoIcon } from "@/components/ui/icons";

/**
 * DESIGN.md Settings `info-tip`: the (i) after a setting's label. A click, tap or Enter pins it open; a mouse
 * hover peeks. Esc or a press outside closes it. The text goes into a live region as it opens, so screen
 * readers hear it (the toggletip pattern), and hover is never the only way in.
 */
export function InfoTip({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const [pinned, setPinned] = useState(false);
  const [peek, setPeek] = useState(false);
  const open = pinned || peek;
  const id = useId();
  const root = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!pinned) return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setPinned(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPinned(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [pinned]);

  return (
    // Positioned against the row's label block (SettingRow), so the bubble starts at the label and fits phones.
    <span
      ref={root}
      className="inline-flex"
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") setPeek(true);
      }}
      onPointerLeave={() => {
        setPeek(false);
      }}
    >
      <button
        type="button"
        aria-label={`About ${label}`}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setPinned((p) => !p);
        }}
        className="text-ink-subtle hover:text-ink aria-expanded:text-ink -my-2.5 grid size-11 place-items-center rounded-md"
      >
        <InfoIcon className="size-4" />
      </button>
      <span
        id={id}
        role="status"
        className={
          open
            ? "bg-surface-3 border-hairline-strong text-ink-muted absolute top-full left-0 z-20 mt-1 w-max max-w-[min(18rem,calc(100vw-3rem))] rounded-md border px-3 py-2 text-xs leading-relaxed shadow-[0_4px_16px_rgb(0_0_0/0.25)]"
            : "sr-only"
        }
      >
        {open ? children : null}
      </span>
    </span>
  );
}
