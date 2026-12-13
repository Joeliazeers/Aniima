import { Suspense } from "react";
import { NavLink } from "@/components/ui/nav-link";
import {
  CompassIcon,
  HomeIcon,
  ListIcon,
  SparklesIcon,
  UserIcon,
} from "@/components/ui/icons";
import { RecReadyDot } from "@/components/recs/ready-dot";
import { getCurrentUser } from "@/server/auth/guards";

const ITEM = "h-16 flex-1";
const ICON = "size-6";

/**
 * Phones' main navigation, signed in only (DESIGN.md, bottom-tab-bar): four of the five tabs need an
 * account. globals.css pads the page for it and hides the top bar's links while it shows.
 */
export async function TabBar() {
  const user = await getCurrentUser();
  if (!user) return null;
  const profile = user.username ? `/u/${user.username}` : "/settings";
  return (
    <nav
      aria-label="Main"
      data-tab-bar
      className="bg-surface-1 border-hairline fixed inset-x-0 bottom-0 z-20 flex border-t pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <NavLink
        href="/home"
        icon={<HomeIcon className={ICON} />}
        className={ITEM}
      >
        Home
      </NavLink>
      <NavLink
        href="/browse"
        icon={<CompassIcon className={ICON} />}
        className={ITEM}
      >
        Browse
      </NavLink>
      <NavLink
        href="/list"
        icon={<ListIcon className={ICON} />}
        className={ITEM}
      >
        List
      </NavLink>
      <NavLink
        href="/discover"
        icon={<SparklesIcon className={ICON} />}
        className={ITEM}
      >
        <span className="relative">
          Discover
          <Suspense>
            <RecReadyDot />
          </Suspense>
        </span>
      </NavLink>
      <NavLink
        href={profile}
        match={[profile, "/settings"]}
        icon={<UserIcon className={ICON} />}
        className={ITEM}
      >
        Profile
      </NavLink>
    </nav>
  );
}
