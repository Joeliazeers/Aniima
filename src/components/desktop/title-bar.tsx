"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { Wordmark } from "@/components/brand/wordmark";
import { SearchPalette } from "@/components/search/search-palette";
import { ThemeToggle } from "@/components/theme-toggle";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/ui/icons";
import { WindowControls } from "./window-controls";

// 40px bar (docs/plan/10): its controls are 32-40px, not 44. The window is pointer-first and the bar height is
// fixed by the plan; every target still clears WCAG 2.5.8's 24px.
const ICON_BUTTON =
  "text-ink-muted hover:bg-surface-2 hover:text-ink disabled:text-ink-tertiary grid size-8 place-items-center rounded-md disabled:hover:bg-transparent";
const GUEST_LINK =
  "hover:bg-surface-2 inline-flex h-8 items-center rounded-md px-3 text-sm font-medium whitespace-nowrap";

const subscribe = (onChange: () => void) => {
  navigation.addEventListener("currententrychange", onChange);
  return () => {
    navigation.removeEventListener("currententrychange", onChange);
  };
};

/** Back/Forward state from the Navigation API (WebView2 is Chromium); Next's client navigations update it. */
function useHistoryButtons() {
  const back = useSyncExternalStore(
    subscribe,
    () => navigation.canGoBack,
    () => false,
  );
  const forward = useSyncExternalStore(
    subscribe,
    () => navigation.canGoForward,
    () => false,
  );
  return { back, forward };
}

/** Replaces SiteHeader in the shell: history, logo, search, theme and the window's own controls. */
export function TitleBar({
  debounceMs,
  signedIn,
}: {
  debounceMs: number;
  signedIn: boolean;
}) {
  const history = useHistoryButtons();
  return (
    <header
      data-tauri-drag-region
      className="bg-canvas border-hairline fixed inset-x-0 top-0 z-30 flex h-10 items-center border-b pl-2 select-none"
    >
      <div className="flex gap-0.5">
        <button
          type="button"
          aria-label="Back"
          title="Back (Alt+Left)"
          aria-keyshortcuts="Alt+ArrowLeft"
          disabled={!history.back}
          onClick={() => {
            window.history.back();
          }}
          className={ICON_BUTTON}
        >
          <ChevronLeftIcon className="size-4" />
        </button>
        <button
          type="button"
          aria-label="Forward"
          title="Forward (Alt+Right)"
          aria-keyshortcuts="Alt+ArrowRight"
          disabled={!history.forward}
          onClick={() => {
            window.history.forward();
          }}
          className={ICON_BUTTON}
        >
          <ChevronRightIcon className="size-4" />
        </button>
      </div>
      <Link
        href={signedIn ? "/home" : "/"}
        className="ml-2 grid h-8 place-items-center rounded-md px-1"
      >
        <Wordmark className="h-6 w-auto" />
      </Link>
      <div
        data-tauri-drag-region
        className="flex flex-1 items-center justify-center gap-2 self-stretch px-4"
      >
        <SearchPalette
          debounceMs={debounceMs}
          triggerClassName="border-border-control text-ink-muted hover:bg-surface-2 inline-flex h-8 w-full max-w-80 items-center justify-between gap-2 rounded-md border px-3 text-sm [&>kbd]:inline [&>span]:inline [&>span]:mr-auto"
        />
      </div>
      {!signedIn && (
        <nav aria-label="Main" className="flex gap-1 pr-2">
          <Link href="/browse" className={GUEST_LINK}>
            Browse
          </Link>
          <Link href="/login" className={GUEST_LINK}>
            Log in
          </Link>
          <Link
            href="/register"
            className={`${GUEST_LINK} bg-surface-1 border-border-control border`}
          >
            Sign up
          </Link>
        </nav>
      )}
      <div className="px-2 [&_button]:min-h-8 [&_button]:min-w-9">
        <ThemeToggle labels="hidden" />
      </div>
      <WindowControls />
    </header>
  );
}
