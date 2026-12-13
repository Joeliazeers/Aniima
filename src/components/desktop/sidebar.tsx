"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { AvatarMenu } from "@/components/auth/avatar-menu";
import { SOURCES } from "@/components/data-sources";
import { cx } from "@/components/ui/cx";
import {
  CompassIcon,
  HomeIcon,
  InfoIcon,
  ListIcon,
  SidebarIcon,
  SparklesIcon,
} from "@/components/ui/icons";
import { Menu, MenuLink } from "@/components/ui/menu";
import { isCurrent } from "@/components/ui/nav-link";

export interface ShellAccount {
  handle: string;
  profileHref: string | null;
  admin: boolean;
}

const ICON = "size-5 shrink-0";
const ROW =
  "flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-sm font-medium";
const QUIET = "text-ink-subtle hover:bg-surface-1 hover:text-ink";

const SECTIONS = [
  { href: "/home", label: "Home", icon: <HomeIcon className={ICON} /> },
  { href: "/browse", label: "Browse", icon: <CompassIcon className={ICON} /> },
  { href: "/list", label: "My List", icon: <ListIcon className={ICON} /> },
  {
    href: "/discover",
    label: "Discover",
    icon: <SparklesIcon className={ICON} />,
  },
];

/**
 * The shell's main navigation (docs/plan/10 Layout), signed in only: the four sections with the tab bar's
 * icons, then the account menu, the required data attribution and the collapse toggle (Ctrl+B, 56px rail).
 */
export function Sidebar({
  account,
  readyDot,
  collapsed,
  onToggle,
}: {
  account: ShellAccount;
  readyDot: ReactNode;
  collapsed: boolean;
  onToggle: () => void;
}) {
  const pathname = usePathname();
  // Collapsed, a label stays the accessible name and becomes the tooltip.
  const label = (text: string) => (
    <span className={collapsed ? "sr-only" : "truncate"}>{text}</span>
  );
  return (
    <aside
      aria-label="Sidebar"
      className="bg-canvas border-hairline fixed top-10 bottom-0 left-0 z-20 flex w-(--shell-side-w) flex-col gap-1 border-r p-2 select-none"
    >
      <nav aria-label="Main" className="flex flex-col gap-1">
        {SECTIONS.map((section, i) => {
          const current = isCurrent(pathname, [section.href]);
          return (
            <Link
              key={section.href}
              href={section.href}
              aria-current={current ? "page" : undefined}
              aria-keyshortcuts={`Control+${String(i + 1)}`}
              title={collapsed ? section.label : undefined}
              className={cx(
                ROW,
                "relative",
                current
                  ? "bg-surface-2 text-ink [&_[data-detail]]:stroke-surface-2 [&_svg]:fill-current"
                  : QUIET,
              )}
            >
              {section.icon}
              {label(section.label)}
              {section.href === "/discover" && (
                <span
                  className={collapsed ? "absolute top-2 left-6" : "ml-auto"}
                >
                  {readyDot}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
      <div className="mt-auto flex flex-col gap-1">
        <AvatarMenu
          {...account}
          align="start"
          label={
            <span
              aria-hidden
              className={collapsed ? "hidden" : "text-ink truncate"}
            >
              @{account.handle}
            </span>
          }
          triggerClassName={cx(
            "hover:bg-surface-1 flex min-h-11 w-full items-center gap-3 rounded-md text-sm font-medium",
            collapsed ? "justify-center" : "px-1.5",
          )}
        />
        {collapsed ? (
          <Menu
            label="Data sources"
            trigger={<InfoIcon className={ICON} />}
            triggerClassName={cx(ROW, QUIET, "justify-center px-0")}
          >
            {SOURCES.map((source) => (
              // _blank: the shell hands it to the default browser instead of leaving the app window.
              <MenuLink key={source.name} href={source.href} target="_blank">
                {source.name}
              </MenuLink>
            ))}
          </Menu>
        ) : (
          <section
            aria-labelledby="shell-sources"
            className="text-ink-subtle px-3 py-2 text-xs leading-relaxed"
          >
            <h2 id="shell-sources" className="text-ink-muted font-medium">
              Data sources
            </h2>
            <ul className="mt-1">
              {SOURCES.map((source) => (
                <li key={source.name}>
                  <a
                    href={source.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-ink underline underline-offset-2"
                  >
                    {source.name}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
        <button
          type="button"
          aria-keyshortcuts="Control+B"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar (Ctrl+B)" : undefined}
          onClick={onToggle}
          className={cx(ROW, QUIET, collapsed && "justify-center px-0")}
        >
          <SidebarIcon className={ICON} />
          {!collapsed && (
            <>
              Collapse
              <kbd className="text-ink-subtle ml-auto text-xs font-normal whitespace-nowrap">
                Ctrl B
              </kbd>
            </>
          )}
        </button>
      </div>
    </aside>
  );
}
