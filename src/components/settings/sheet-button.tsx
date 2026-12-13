"use client";

import { useState, type ReactNode } from "react";
import { Sheet } from "@/components/ui/sheet";

export const SECONDARY =
  "bg-surface-1 border-border-control hover:bg-surface-2 inline-flex h-11 items-center rounded-md border px-3.5 text-sm font-medium";

/** A Settings row's button that opens a sheet around server-rendered forms (import, sync), so re-renders reach them. */
export function SheetButton({
  label,
  title,
  children,
}: {
  label: string;
  title: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          setOpen(true);
        }}
        className={SECONDARY}
      >
        {label}
      </button>
      {open && (
        <Sheet
          title={title}
          closeLabel={`Close ${title}`}
          onRequestClose={() => {
            setOpen(false);
          }}
        >
          {children}
        </Sheet>
      )}
    </>
  );
}
