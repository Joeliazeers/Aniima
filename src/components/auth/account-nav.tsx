import Link from "next/link";
import { getCurrentUser } from "@/server/auth/guards";
import { AvatarMenu } from "./avatar-menu";

/** The header's account corner. Reads the session, so the header renders it inside Suspense. */
export async function AccountNav() {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <div className="flex items-center gap-1">
        <Link
          href="/login"
          className="hover:bg-surface-2 inline-flex min-h-11 items-center rounded-md px-3.5 text-sm font-medium whitespace-nowrap"
        >
          Log in
        </Link>
        <Link
          href="/register"
          // Phones keep only "Log in": the bar has no room for both (register is one tap from there).
          className="bg-surface-1 border-border-control hover:bg-surface-2 hidden min-h-11 items-center rounded-md border px-3.5 text-sm font-medium whitespace-nowrap md:inline-flex"
        >
          Sign up
        </Link>
      </div>
    );
  }
  return (
    <AvatarMenu
      handle={user.username ?? user.name}
      profileHref={user.username ? `/u/${user.username}` : null}
      admin={user.role === "admin"}
    />
  );
}
