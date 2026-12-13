"use client";

import { useEffect, useRef, useState } from "react";
import { AlertIcon, CheckIcon, CloseIcon } from "@/components/ui/icons";

// DESIGN.md toast: one at a time, Undo toasts stay 20 s, plain ones 5 s, failures until dismissed.
// The timer pauses while the toast is hovered, focused, or the tab is hidden.

const UNDO_MS = 20_000;
const INFO_MS = 5_000;

export interface ToastData {
  tone: "undo" | "info" | "error";
  message: string;
  retry?: () => void;
  /** A new key restarts the timer even when the message repeats. */
  key: number;
}

export function Toast({
  toast,
  undoCount,
  onUndo,
  onClose,
}: {
  toast: ToastData | null;
  undoCount: number;
  onUndo: () => void;
  onClose: () => void;
}) {
  // Hover/focus hold belongs to one toast: a card dismissed under the pointer never gets its pointerleave.
  const [hoveredKey, setHoveredKey] = useState<number | null>(null);
  const [tabHidden, setTabHidden] = useState(false);
  const held = tabHidden || (toast !== null && hoveredKey === toast.key);
  const remaining = useRef(0);

  // A new toast gets a fresh budget; errors never time out.
  useEffect(() => {
    if (!toast) return;
    remaining.current = toast.tone === "undo" ? UNDO_MS : INFO_MS;
  }, [toast]);

  useEffect(() => {
    if (!toast || toast.tone === "error" || held) return;
    const started = Date.now();
    const timer = setTimeout(onClose, remaining.current);
    return () => {
      clearTimeout(timer);
      remaining.current -= Date.now() - started;
    };
  }, [toast, held, onClose]);

  useEffect(() => {
    const onVisibility = () => {
      setTabHidden(document.hidden);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  const showUndo = toast?.tone === "undo" && undoCount > 0;
  const Icon = toast?.tone === "error" ? AlertIcon : CheckIcon;
  const card = toast && (
    <div
      key={toast.key}
      onPointerEnter={() => {
        setHoveredKey(toast.key);
      }}
      onPointerLeave={() => {
        setHoveredKey(null);
      }}
      onFocus={() => {
        setHoveredKey(toast.key);
      }}
      onBlur={() => {
        setHoveredKey(null);
      }}
      className="bg-surface-3 border-hairline-strong pointer-events-auto flex max-w-md min-w-0 items-center gap-3 rounded-md border py-1 pr-1 pl-4 text-sm shadow-[0_8px_24px_rgb(0_0_0/0.35)]"
    >
      <Icon
        className={
          toast.tone === "error"
            ? "text-danger size-4 shrink-0"
            : "text-semantic-success size-4 shrink-0"
        }
      />
      <p className="min-w-0 flex-1 py-2">{toast.message}</p>
      {showUndo && (
        <button
          type="button"
          onClick={onUndo}
          className="text-link min-h-11 shrink-0 rounded-sm px-2 font-medium whitespace-nowrap"
        >
          Undo
          {undoCount > 1 && (
            <span className="text-ink-subtle font-normal">
              {" "}
              · {undoCount - 1} more
            </span>
          )}
        </button>
      )}
      {toast.retry && (
        <button
          type="button"
          onClick={() => {
            onClose();
            toast.retry?.();
          }}
          className="text-link min-h-11 shrink-0 rounded-sm px-2 font-medium"
        >
          Retry
        </button>
      )}
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss"
        className="text-ink-subtle hover:text-ink grid size-11 shrink-0 place-items-center rounded-sm"
      >
        <CloseIcon className="size-4" />
      </button>
    </div>
  );
  // Two live regions that always exist, so a failure is announced as an alert and the rest politely.
  const region =
    "pointer-events-none fixed inset-x-0 bottom-(--tab-bar-h) z-50 flex justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:justify-end";
  return (
    <>
      <div role="status" className={region}>
        {toast?.tone !== "error" && card}
      </div>
      <div role="alert" className={region}>
        {toast?.tone === "error" && card}
      </div>
    </>
  );
}
