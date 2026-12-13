"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cx } from "./cx";

type ItemProps = {
  href: string;
  children: ReactNode;
  /** Tab-bar items: an icon above the label, filled when current (see icons.tsx). */
  icon?: ReactNode;
  className?: string;
};

/** A nav item that marks the page you are on; a section's sub-pages keep the parent current. */
export function NavLink({
  match,
  ...item
}: ItemProps & {
  /** The sections that make this item current (default: its own). */
  match?: string[];
}) {
  const pathname = usePathname();
  return (
    <NavItem {...item} current={isCurrent(pathname, match ?? [item.href])} />
  );
}

/** Whether the page belongs to one of these sections (a sub-page keeps its section current). */
export const isCurrent = (pathname: string, sections: string[]) =>
  sections.some((section) =>
    section === "/"
      ? pathname === "/"
      : pathname === section || pathname.startsWith(`${section}/`),
  );

/** The item without the pathname: NavLink's Suspense fallback, so the streamed-in link doesn't shift the bar. */
export function NavItem({
  href,
  children,
  icon,
  className,
  current,
}: ItemProps & { current: boolean }) {
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={cx(
        "inline-flex min-h-11 min-w-11 items-center justify-center text-sm font-medium whitespace-nowrap",
        icon
          ? "flex-col gap-1 text-xs [&[aria-current=page]_[data-detail]]:stroke-surface-1 [&[aria-current=page]_svg]:fill-current"
          : "border-b-2 px-3",
        current ? "text-ink" : "text-ink-subtle",
        !icon && (current ? "border-ink" : "border-transparent"),
        className,
      )}
    >
      {icon}
      {children}
    </Link>
  );
}
