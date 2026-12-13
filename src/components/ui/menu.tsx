"use client";

import Link from "next/link";
import {
  createContext,
  use,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { cx } from "./cx";
import { nextIndex } from "./roving";

// Menu button (WAI-ARIA APG): Enter/Space/ArrowDown open it on the checked or first item, arrows move,
// Esc closes and returns focus to the button, Tab or a click outside closes it.

const ITEM = "[role^=menuitem]";
const ITEM_CLASS =
  "hover:bg-surface-4 focus-visible:bg-surface-4 flex min-h-11 w-full items-center gap-3 px-3 text-left text-sm focus-visible:-outline-offset-2";
/** Gap the menu keeps from the viewport edges after it is nudged inside. */
const EDGE_PX = 8;

/** Choosing an item closes its menu and returns focus to the button. */
const CloseMenu = createContext<() => void>(() => undefined);

export function Menu({
  label,
  trigger,
  triggerClassName,
  align = "start",
  contextMenuOn,
  children,
}: {
  /** The button's accessible name. */
  label: string;
  trigger: ReactNode;
  triggerClassName: string;
  align?: "start" | "end";
  /** Right-clicking this element opens the menu at the pointer (the desktop shell's cards, docs/plan/10). */
  contextMenuOn?: HTMLElement | null;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [point, setPoint] = useState<{ x: number; y: number } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const close = () => {
    setOpen(false);
    button.current?.focus();
  };

  useEffect(() => {
    if (!contextMenuOn) return;
    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      // The keyboard's Menu key reports no pointer position: open at the button instead.
      setPoint(e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : null);
      setOpen(true);
    };
    contextMenuOn.addEventListener("contextmenu", onContextMenu);
    return () => {
      contextMenuOn.removeEventListener("contextmenu", onContextMenu);
    };
  }, [contextMenuOn]);

  useEffect(() => {
    if (!open || !menu.current) return;
    // Keep the menu on screen: shift it sideways, and open it upwards when there's no room below.
    const style = menu.current.style;
    const r = menu.current.getBoundingClientRect();
    if (point) {
      const flip = point.y + r.height > innerHeight - EDGE_PX;
      Object.assign(style, {
        position: "fixed",
        translate: "",
        left: `${String(Math.min(point.x, innerWidth - EDGE_PX - r.width))}px`,
        right: "auto",
        top: `${String(flip ? Math.max(EDGE_PX, point.y - r.height) : point.y)}px`,
        marginTop: "0",
      });
    } else {
      const shift =
        r.left < EDGE_PX
          ? EDGE_PX - r.left
          : Math.min(0, innerWidth - EDGE_PX - r.right);
      style.translate = `${String(shift)}px 0`;
      if (r.bottom > innerHeight - EDGE_PX && r.top - r.height > EDGE_PX) {
        style.top = "auto";
        style.bottom = "100%";
        style.marginBottom = "4px";
      }
    }
    const items = root.current?.querySelectorAll<HTMLElement>(ITEM);
    const checked = root.current?.querySelector<HTMLElement>(
      `${ITEM}[aria-checked=true]`,
    );
    (checked ?? items?.[0])?.focus();
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open, point]);

  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (e.key === "Tab") {
      setOpen(false);
      return;
    }
    const items = [...e.currentTarget.querySelectorAll<HTMLElement>(ITEM)];
    const current = items.indexOf(document.activeElement as HTMLElement);
    const next = nextIndex(e.key, current, items.length);
    if (next === null || e.key === "ArrowLeft" || e.key === "ArrowRight")
      return;
    e.preventDefault();
    items[next]?.focus();
  };

  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => {
          setPoint(null);
          setOpen((o) => !o);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={triggerClassName}
      >
        {trigger}
      </button>
      {open && (
        <div
          ref={menu}
          id={menuId}
          role="menu"
          aria-label={label}
          onKeyDown={onMenuKey}
          className={cx(
            "bg-surface-3 border-hairline-strong absolute top-full z-40 mt-1 w-56 rounded-md border py-1 shadow-[0_8px_24px_rgb(0_0_0/0.35)]",
            align === "end" ? "right-0" : "left-0",
          )}
        >
          <CloseMenu value={close}>{children}</CloseMenu>
        </div>
      )}
    </div>
  );
}

export function MenuItem({
  onSelect,
  checked,
  icon,
  tone = "default",
  children,
}: {
  onSelect: () => void;
  /** Set for a choice among options (menuitemradio); leave out for a plain command. */
  checked?: boolean;
  icon?: ReactNode;
  tone?: "default" | "danger";
  children: ReactNode;
}) {
  const close = use(CloseMenu);
  return (
    <button
      type="button"
      role={checked === undefined ? "menuitem" : "menuitemradio"}
      aria-checked={checked}
      tabIndex={-1}
      onClick={() => {
        close();
        onSelect();
      }}
      className={cx(ITEM_CLASS, tone === "danger" ? "text-danger" : "text-ink")}
    >
      <span className="grid size-4 shrink-0 place-items-center">{icon}</span>
      <span className="flex-1">{children}</span>
    </button>
  );
}

/** A menu item that is a real link (open in a new tab works); choosing it closes the menu. */
export function MenuLink({
  href,
  target,
  children,
}: {
  href: string;
  target?: "_blank";
  children: ReactNode;
}) {
  const close = use(CloseMenu);
  return (
    <Link
      href={href}
      target={target}
      rel={target && "noopener noreferrer"}
      role="menuitem"
      tabIndex={-1}
      onClick={close}
      className={cx(ITEM_CLASS, "text-ink")}
    >
      <span className="size-4 shrink-0" />
      <span className="flex-1">{children}</span>
    </Link>
  );
}

export function MenuSeparator() {
  return <div role="separator" className="bg-hairline-strong my-1 h-px" />;
}
