"use client";

import type { Window } from "@tauri-apps/api/window";
import { useSyncExternalStore } from "react";

const noSubscribe = () => () => undefined;

/** True inside the Tauri window (data-shell, set by SHELL_SCRIPT). The server and every browser say false. */
export function useIsShell() {
  return useSyncExternalStore(
    noSubscribe,
    () => document.documentElement.dataset.shell === "desktop",
    () => false,
  );
}

/** Runs a window command. The Tauri API is imported only here, so the web never downloads it. */
export function withWindow(action: (window: Window) => Promise<unknown>) {
  import("@tauri-apps/api/window")
    .then(({ getCurrentWindow }) => action(getCurrentWindow()))
    .catch((error: unknown) => {
      console.error("desktop window command failed", error);
    });
}
