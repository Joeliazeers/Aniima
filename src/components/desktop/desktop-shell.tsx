"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { SIDEBAR_KEY } from "./shell-script";
import { shellShortcut } from "./shortcuts";
import { Sidebar, type ShellAccount } from "./sidebar";
import { TitleBar } from "./title-bar";
import { useIsShell, withWindow } from "./use-shell";

const isEditable = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

/** The desktop window's chrome (docs/plan/10). Renders nothing in a browser, so the web stays as it is. */
export function DesktopShell(props: {
  debounceMs: number;
  account: ShellAccount | null;
  readyDot: ReactNode;
}) {
  return useIsShell() ? <Chrome {...props} /> : null;
}

function Chrome({
  debounceMs,
  account,
  readyDot,
}: {
  debounceMs: number;
  account: ShellAccount | null;
  readyDot: ReactNode;
}) {
  const router = useRouter();
  // Mounted only after hydration, so reading the attribute SHELL_SCRIPT restored is safe here.
  const [collapsed, setCollapsed] = useState(
    () => document.documentElement.dataset.sidebar === "collapsed",
  );
  const signedIn = account !== null;

  useEffect(() => {
    const root = document.documentElement;
    if (collapsed) root.dataset.sidebar = "collapsed";
    else delete root.dataset.sidebar;
    try {
      localStorage.setItem(SIDEBAR_KEY, collapsed ? "collapsed" : "expanded");
    } catch (error) {
      console.warn("sidebar state not saved", error);
    }
  }, [collapsed]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const action = shellShortcut(e, signedIn);
      if (!action) return;
      e.preventDefault();
      if (action.type === "go") router.push(action.href);
      // Same gate as the title-bar buttons: never step back onto another origin (MAL OAuth) with no chrome.
      else if (action.type === "back") {
        if (navigation.canGoBack) history.back();
      } else if (action.type === "forward") {
        if (navigation.canGoForward) history.forward();
      }
      else if (action.type === "reload") location.reload();
      else if (action.type === "sidebar") setCollapsed((c) => !c);
      else
        withWindow(async (w) => {
          await w.setFullscreen(!(await w.isFullscreen()));
        });
    };
    // Desktop apps have no "Inspect / Save as" menu; text fields keep theirs (spellcheck, paste).
    const onContextMenu = (e: MouseEvent) => {
      if (!isEditable(e.target)) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("contextmenu", onContextMenu);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("contextmenu", onContextMenu);
    };
  }, [router, signedIn]);

  return (
    <>
      <TitleBar debounceMs={debounceMs} signedIn={signedIn} />
      {account && (
        <Sidebar
          account={account}
          readyDot={readyDot}
          collapsed={collapsed}
          onToggle={() => {
            setCollapsed((c) => !c);
          }}
        />
      )}
    </>
  );
}
