"use client";

import { useId } from "react";

/**
 * A number in a range. Native range input: arrows ±step, Home/End the ends, PageUp/PageDown ±pageStep.
 * `onValueChange` fires live while dragging; `onCommit` on release or key press (run the query there).
 */
export function Slider({
  value,
  onValueChange,
  onCommit,
  label,
  min,
  max,
  step,
  pageStep,
  valueText,
}: {
  value: number;
  onValueChange: (value: number) => void;
  onCommit?: (value: number) => void;
  label: string;
  min: number;
  max: number;
  step: number;
  pageStep: number;
  valueText: (value: number) => string;
}) {
  const id = useId();
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  return (
    <div className="text-ink text-sm">
      <div className="flex items-center justify-between">
        <label htmlFor={id} className="font-medium">
          {label}
        </label>
        <input
          type="number"
          aria-label={`${label} value`}
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => {
            if (e.target.value === "") return;
            const next = clamp(e.target.valueAsNumber);
            onValueChange(next);
            onCommit?.(next);
          }}
          className="border-border-control bg-surface-1 h-11 w-20 rounded-md border px-3 text-right tabular-nums"
        />
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={valueText(value)}
        style={
          {
            "--fill": `${String(((value - min) / (max - min)) * 100)}%`,
          } as React.CSSProperties
        }
        onChange={(e) => {
          onValueChange(e.target.valueAsNumber);
        }}
        onPointerUp={(e) => {
          onCommit?.(e.currentTarget.valueAsNumber);
        }}
        onKeyDown={(e) => {
          const page =
            e.key === "PageUp"
              ? pageStep
              : e.key === "PageDown"
                ? -pageStep
                : 0;
          if (!page) return;
          e.preventDefault();
          const next = clamp(value + page);
          onValueChange(next);
          onCommit?.(next);
        }}
        onKeyUp={(e) => {
          if (e.key.startsWith("Arrow") || e.key === "Home" || e.key === "End")
            onCommit?.(e.currentTarget.valueAsNumber);
        }}
        className="slider h-11 w-full cursor-pointer"
      />
    </div>
  );
}
