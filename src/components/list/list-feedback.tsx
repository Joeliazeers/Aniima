"use client";

import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { restoreListEntry } from "@/app/(app)/list/actions";
import type { EntryFields } from "@/server/list/rules";
import { Toast, type ToastData } from "./toast";

// The undo history and the one toast (DESIGN.md toast, "The Undo Never Expires Silently Rule").
// Lives in the (app) layout, so it survives client navigation and ends with the tab.

const UNDO_HISTORY = 20;

export interface UndoItem {
  mediaId: number;
  /** What restoreListEntry writes back (null = the title wasn't on the list). */
  previous: EntryFields | null;
  message: string;
}

type Listener = (entry: EntryFields | null) => void;

interface ListFeedback {
  /** A saved change: joins the undo history and shows its toast. */
  saved: (item: UndoItem) => void;
  /**
   * Hears an undo of this title. Rows that "Load more" appended are not re-rendered by refresh(),
   * so the undo tells them directly.
   */
  onRestore: (mediaId: number, listener: Listener) => () => void;
  /** A save that failed: a toast that stays until dismissed, with Retry when given. */
  failed: (message: string, retry?: () => void) => void;
  /** A plain confirmation without Undo. */
  notice: (message: string) => void;
}

const Context = createContext<ListFeedback | null>(null);

export function useListFeedback() {
  const value = use(Context);
  if (!value) throw new Error("useListFeedback outside ListFeedbackProvider");
  return value;
}

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

export function ListFeedbackProvider({ children }: { children: ReactNode }) {
  // Read and written only in event handlers; `undoCount` mirrors its length for rendering.
  const history = useRef<UndoItem[]>([]);
  const [undoCount, setUndoCount] = useState(0);
  const [toast, setToast] = useState<ToastData | null>(null);
  const [, startTransition] = useTransition();
  const undoRef = useRef<() => void>(undefined);
  const listeners = useRef(new Map<number, Set<Listener>>());

  const onRestore = useCallback((mediaId: number, listener: Listener) => {
    const set = listeners.current.get(mediaId) ?? new Set();
    set.add(listener);
    listeners.current.set(mediaId, set);
    return () => {
      set.delete(listener);
    };
  }, []);

  const setHistory = useCallback((items: UndoItem[]) => {
    history.current = items.slice(-UNDO_HISTORY);
    setUndoCount(history.current.length);
  }, []);

  const saved = useCallback(
    (item: UndoItem) => {
      setHistory([...history.current, item]);
      setToast({ tone: "undo", message: item.message, key: Date.now() });
    },
    [setHistory],
  );

  const failed = useCallback((message: string, retry?: () => void) => {
    setToast({ tone: "error", message, retry, key: Date.now() });
  }, []);

  const notice = useCallback((message: string) => {
    setToast({ tone: "info", message, key: Date.now() });
  }, []);

  const undo = useCallback(() => {
    const item = history.current.at(-1);
    if (!item) return;
    const rest = history.current.slice(0, -1);
    setHistory(rest);
    startTransition(async () => {
      try {
        const result = await restoreListEntry({
          mediaId: item.mediaId,
          snapshot: item.previous,
        });
        if (!result.ok) {
          failed("Couldn't undo: the entry changed since.");
          return;
        }
        for (const listener of listeners.current.get(item.mediaId) ?? [])
          listener(item.previous);
        // The toast keeps offering the change before this one, if any.
        setToast({
          tone: rest.length ? "undo" : "info",
          message: "Change undone",
          key: Date.now(),
        });
      } catch {
        setHistory([...history.current, item]);
        failed("Couldn't undo. Check your connection.", () => {
          undoRef.current?.();
        });
      }
    });
  }, [failed, setHistory]);

  useEffect(() => {
    undoRef.current = undo;
  }, [undo]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "z" || !(e.metaKey || e.ctrlKey)) return;
      if (e.shiftKey || isTyping(e.target) || !history.current.length) return;
      e.preventDefault();
      undo();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [undo]);

  const close = useCallback(() => {
    setToast(null);
  }, []);
  const value = useMemo(
    () => ({ saved, failed, notice, onRestore }),
    [saved, failed, notice, onRestore],
  );
  return (
    <Context value={value}>
      {children}
      <Toast
        toast={toast}
        undoCount={undoCount}
        onUndo={undo}
        onClose={close}
      />
    </Context>
  );
}
