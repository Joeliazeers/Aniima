"use client";

import {
  createContext,
  use,
  useEffect,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import {
  notInterestedAction,
  undoNotInterestedAction,
} from "@/app/(app)/discover/actions";
import { useListFeedback } from "@/components/list/list-feedback";
import { EyeOffIcon } from "@/components/ui/icons";
import { MenuItem, MenuSeparator } from "@/components/ui/menu";

const Hide = createContext<(() => void) | null>(null);

/**
 * DESIGN.md "Not interested": the card is replaced in place by a same-size tile with Undo, so the
 * row keeps its shape. Wraps one rec card (its <li>); the menu item below reaches it through context.
 */
export function NotInterestedSlot({
  mediaId,
  title,
  children,
}: {
  mediaId: number;
  title: string;
  children: ReactNode;
}) {
  const { failed } = useListFeedback();
  const [hidden, setHidden] = useState(false);
  const [, startTransition] = useTransition();
  const undoRef = useRef<HTMLButtonElement>(null);
  // Focus follows the swap: to Undo when hidden, back to the card's More button after Undo (found by
  // its accessible name: the card is a bare <li> in the grid, with no wrapper to hold a ref).
  const [focus, setFocus] = useState<"undo" | "card" | null>(null);
  useEffect(() => {
    if (focus === "undo") undoRef.current?.focus();
    if (focus === "card")
      document
        .querySelector<HTMLElement>(
          `[aria-label="Add ${CSS.escape(title)} to list"]`,
        )
        ?.focus();
  }, [focus, hidden, title]);

  const hide = () => {
    setHidden(true);
    setFocus("undo");
    startTransition(async () => {
      try {
        await notInterestedAction({ mediaId });
      } catch {
        setHidden(false);
        setFocus("card");
        failed(`Couldn't hide ${title}. Check your connection.`, hide);
      }
    });
  };
  const undo = () => {
    setHidden(false);
    setFocus("card");
    startTransition(async () => {
      try {
        await undoNotInterestedAction({ mediaId });
      } catch {
        setHidden(true);
        setFocus("undo");
        failed(`Couldn't bring ${title} back. Check your connection.`, undo);
      }
    });
  };

  if (!hidden) return <Hide value={hide}>{children}</Hide>;
  return (
    <li>
      <div className="bg-surface-1 border-hairline flex aspect-[2/3] flex-col items-center justify-center gap-2 rounded-sm border">
        <EyeOffIcon className="text-ink-subtle size-6" />
        <span className="text-sm font-medium">Hidden</span>
      </div>
      <p className="text-ink-subtle mt-2 text-xs">
        You won&apos;t see it in New picks.
      </p>
      <button
        ref={undoRef}
        type="button"
        onClick={undo}
        aria-label={`Undo: show ${title} again`}
        className="text-link -ml-1 inline-flex min-h-11 items-center px-1 text-sm font-medium"
      >
        Undo
      </button>
      <span role="status" className="sr-only">
        {title} hidden
      </span>
    </li>
  );
}

/** "Not interested" in a rec card's More menu (New sections only). */
export function NotInterestedItem() {
  const hide = use(Hide);
  if (!hide) return null;
  return (
    <>
      <MenuSeparator />
      <MenuItem onSelect={hide} icon={<EyeOffIcon className="size-4" />}>
        Not interested
      </MenuItem>
    </>
  );
}
