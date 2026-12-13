"use client";

import { useEffect, useState, type ReactNode } from "react";
import { cx } from "@/components/ui/cx";
import { withWindow } from "./use-shell";

// Windows caption buttons: 46px wide, hairline glyphs like the system's, Close turns red on hover.
const CONTROL =
  "text-ink-muted hover:text-ink grid h-10 w-[46px] place-items-center transition-colors duration-120 ease-out motion-reduce:transition-none focus-visible:-outline-offset-2";

function Glyph({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 10 10"
      className="size-2.5"
      fill="none"
      stroke="currentColor"
      strokeWidth={1}
      aria-hidden
    >
      {children}
    </svg>
  );
}

/** Minimize, maximize/restore and close for the undecorated window (docs/plan/10 Layout). */
export function WindowControls() {
  const [maximized, setMaximized] = useState(false);

  // A maximize from Win+Up or a Snap also resizes the page, so the DOM event keeps the glyph honest.
  useEffect(() => {
    const sync = () => {
      withWindow(async (w) => {
        setMaximized(await w.isMaximized());
      });
    };
    sync();
    window.addEventListener("resize", sync);
    return () => {
      window.removeEventListener("resize", sync);
    };
  }, []);

  return (
    <div className="flex self-stretch">
      <button
        type="button"
        aria-label="Minimize"
        title="Minimize"
        onClick={() => {
          withWindow((w) => w.minimize());
        }}
        className={cx(CONTROL, "hover:bg-surface-2")}
      >
        <Glyph>
          <path d="M0 5.5h10" />
        </Glyph>
      </button>
      <button
        type="button"
        aria-label={maximized ? "Restore" : "Maximize"}
        title={maximized ? "Restore" : "Maximize"}
        onClick={() => {
          withWindow((w) => w.toggleMaximize());
        }}
        className={cx(CONTROL, "hover:bg-surface-2")}
      >
        <Glyph>
          {maximized ? (
            <path d="M2.5 2.5V.5h7v7h-2M.5 2.5h7v7h-7Z" />
          ) : (
            <rect x=".5" y=".5" width="9" height="9" />
          )}
        </Glyph>
      </button>
      <button
        type="button"
        aria-label="Close"
        title="Close"
        onClick={() => {
          withWindow((w) => w.close());
        }}
        className={cx(CONTROL, "hover:bg-danger-fill hover:text-on-primary")}
      >
        <Glyph>
          <path d="m.5.5 9 9m0-9-9 9" />
        </Glyph>
      </button>
    </div>
  );
}
