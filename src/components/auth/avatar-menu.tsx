"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Menu, MenuItem, MenuLink, MenuSeparator } from "@/components/ui/menu";

type State = "idle" | "pending" | "failed";

/** The account corner (DESIGN.md, avatar-menu): Profile, Settings, Admin for admins, Log out. */
export function AvatarMenu({
  handle,
  profileHref,
  admin,
  label,
  align = "end",
  triggerClassName = "hover:bg-surface-2 grid size-11 place-items-center rounded-full",
}: {
  handle: string;
  profileHref: string | null;
  admin: boolean;
  /** Shown after the avatar inside the button (the desktop sidebar's @handle row, docs/plan/10). */
  label?: ReactNode;
  align?: "start" | "end";
  triggerClassName?: string;
}) {
  const router = useRouter();
  const [state, setState] = useState<State>("idle");

  // Ends this device's session through Better Auth, then re-renders the page as a guest.
  async function logOut() {
    setState("pending");
    const res = await fetch("/api/auth/sign-out", {
      method: "POST",
      // Better Auth refuses a body-less POST (415), so the session would silently survive.
      headers: { "content-type": "application/json" },
      body: "{}",
    }).catch(() => null);
    if (!res?.ok) {
      setState("failed");
      return;
    }
    router.replace("/");
    router.refresh();
  }

  return (
    <div className="relative" aria-busy={state === "pending" || undefined}>
      <Menu
        label={`Account menu for @${handle}`}
        align={align}
        trigger={
          <>
            <span className="bg-surface-3 text-ink grid size-8 shrink-0 place-items-center rounded-full text-sm font-medium uppercase">
              {handle.charAt(0)}
            </span>
            {label}
          </>
        }
        triggerClassName={triggerClassName}
      >
        <p
          aria-hidden
          className="text-ink-subtle truncate pt-2 pr-3 pb-1 pl-10 text-xs"
        >
          @{handle}
        </p>
        {profileHref && <MenuLink href={profileHref}>Profile</MenuLink>}
        <MenuLink href="/settings">Settings</MenuLink>
        {admin && <MenuLink href="/admin">Admin</MenuLink>}
        <MenuSeparator />
        <MenuItem
          onSelect={() => {
            if (state !== "pending") void logOut();
          }}
        >
          Log out
        </MenuItem>
      </Menu>
      <p
        role="status"
        className={`bg-surface-3 border-hairline-strong text-danger absolute ${align === "end" ? "top-full right-0 mt-1" : "bottom-full left-0 mb-1"} rounded-md border px-3 py-2 text-xs whitespace-nowrap empty:hidden`}
      >
        {state === "failed" ? "Couldn't log out. Try again." : ""}
      </p>
    </div>
  );
}
