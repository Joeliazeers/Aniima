"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { CloseIcon } from "./icons";

/**
 * DESIGN.md `sheet`: bottom sheet on phones, 480px side sheet from 768px. A native modal <dialog> gives
 * the focus trap, Esc and focus return. Esc, the backdrop, the handle and Close all call `onRequestClose`,
 * so the caller decides whether unsaved edits ask first. With `onSubmit` the whole sheet is one form; without it
 * the body holds forms of its own (Settings' import and sync).
 */
export function Sheet({
  title,
  closeLabel,
  onRequestClose,
  onSubmit,
  footer,
  children,
}: {
  title: string;
  closeLabel: string;
  onRequestClose: () => void;
  onSubmit?: () => void;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onRequestClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onRequestClose();
      }}
      className="bg-surface-2 text-ink border-hairline-strong backdrop:bg-semantic-overlay starting:translate-y-full md:starting:translate-x-full md:starting:translate-y-0 m-0 mt-auto max-h-[90dvh] w-full max-w-none rounded-t-xl border transition-transform duration-250 ease-out motion-reduce:transition-none md:mt-0 md:ml-auto md:h-dvh md:max-h-none md:w-[480px] md:rounded-none md:border-y-0 md:border-r-0"
    >
      <Body onSubmit={onSubmit}>
        <button
          type="button"
          onClick={onRequestClose}
          aria-label={closeLabel}
          className="mx-auto grid h-6 w-16 place-items-center md:hidden"
        >
          <span className="bg-hairline-strong h-1 w-10 rounded-full" />
        </button>
        <header className="flex items-start gap-3 px-6 pt-2 md:pt-6">
          <h2
            id={titleId}
            className="min-w-0 flex-1 text-lg leading-snug font-semibold"
          >
            {title}
          </h2>
          <button
            type="button"
            onClick={onRequestClose}
            aria-label="Close"
            className="text-ink-subtle hover:text-ink -mt-2 -mr-3 grid size-11 shrink-0 place-items-center rounded-md"
          >
            <CloseIcon className="size-5" />
          </button>
        </header>
        <div className="overflow-y-auto px-6 py-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {children}
        </div>
        {footer !== undefined && (
          <footer className="border-hairline mt-auto flex flex-wrap items-center gap-3 border-t px-6 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {footer}
          </footer>
        )}
      </Body>
    </dialog>
  );
}

const BODY = "flex max-h-[inherit] flex-col md:h-full";

function Body({
  onSubmit,
  children,
}: {
  onSubmit: (() => void) | undefined;
  children: ReactNode;
}) {
  if (!onSubmit) return <div className={BODY}>{children}</div>;
  return (
    <form
      method="dialog"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className={BODY}
    >
      {children}
    </form>
  );
}
