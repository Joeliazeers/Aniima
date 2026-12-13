"use client";

import { useRef, useState } from "react";
import { MinusIcon, PlusIcon } from "@/components/ui/icons";
import { progressText, unitLabel } from "./status";

// DESIGN.md progress-stepper: [ − ]  7 / 12  [ + ]. Long-press + adds 5; the value opens an input.

const LONG_PRESS_MS = 500;
const LONG_PRESS_STEP = 5;

const BUTTON =
  "grid size-11 shrink-0 place-items-center rounded-md text-ink hover:bg-surface-2 disabled:text-ink-tertiary disabled:hover:bg-transparent";

export function ProgressStepper({
  kind,
  title,
  progress,
  total,
  max,
  onChange,
}: {
  kind: "anime" | "manga";
  title: string;
  progress: number;
  /** Shown after the slash; null shows "?". */
  total: number | null;
  /** The highest value the rules accept; null = no cap (unknown total, or airing). */
  max: number | null;
  onChange: (progress: number) => void;
}) {
  const [editing, setEditing] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const longPressed = useRef(false);
  const unit = unitLabel(kind);
  const clamp = (n: number) => Math.max(0, max === null ? n : Math.min(n, max));
  const atMax = max !== null && progress >= max;

  const set = (n: number) => {
    const next = clamp(n);
    if (next !== progress) onChange(next);
  };
  const endPress = () => {
    clearTimeout(timer.current);
  };

  return (
    <div className="bg-surface-1 border-border-control inline-flex h-11 items-center rounded-md border">
      <button
        type="button"
        className={BUTTON}
        disabled={progress <= 0}
        aria-label={`${unit} back, ${title}`}
        onClick={() => {
          set(progress - 1);
        }}
      >
        <MinusIcon className="size-4" />
      </button>
      {editing ? (
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={max ?? undefined}
          defaultValue={progress}
          aria-label={`${unit} of ${title}`}
          // The input replaces the value the user just tapped, so focus belongs here.

          autoFocus
          onFocus={(e) => {
            e.currentTarget.select();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") {
              e.currentTarget.value = String(progress);
              e.currentTarget.blur();
            }
          }}
          onBlur={(e) => {
            setEditing(false);
            const n = e.currentTarget.valueAsNumber;
            if (Number.isInteger(n)) set(n);
          }}
          className="bg-canvas h-9 w-16 rounded-sm text-center text-sm tabular-nums"
        />
      ) : (
        <button
          type="button"
          onClick={() => {
            setEditing(true);
          }}
          aria-label={`${unit} ${String(progress)} of ${total === null ? "unknown" : String(total)}, ${title}. Type a number`}
          className="hover:bg-surface-2 h-11 min-w-16 rounded-sm px-2 text-sm font-medium whitespace-nowrap tabular-nums"
        >
          {progressText(progress, total)}
        </button>
      )}
      <button
        type="button"
        className={BUTTON}
        disabled={atMax}
        aria-label={`Mark ${unit.toLowerCase()} ${String(progress + 1)} of ${title} done`}
        onPointerDown={() => {
          longPressed.current = false;
          timer.current = setTimeout(() => {
            longPressed.current = true;
            set(progress + LONG_PRESS_STEP);
          }, LONG_PRESS_MS);
        }}
        onPointerUp={endPress}
        onPointerLeave={endPress}
        onPointerCancel={endPress}
        onContextMenu={(e) => {
          e.preventDefault();
        }}
        onClick={() => {
          if (longPressed.current) longPressed.current = false;
          else set(progress + 1);
        }}
      >
        <PlusIcon className="size-4" />
      </button>
      <span aria-live="polite" className="sr-only">
        {`${unit} ${String(progress)}${total === null ? "" : ` of ${String(total)}`}`}
      </span>
    </div>
  );
}
