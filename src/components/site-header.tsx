import Link from "next/link";
import { Suspense } from "react";
import { config } from "@/config";
import { NavItem, NavLink } from "@/components/ui/nav-link";
import { SearchPalette } from "@/components/search/search-palette";
import { RecReadyDot } from "@/components/recs/ready-dot";
import { Wordmark } from "@/components/brand/wordmark";
import { AccountNav } from "@/components/auth/account-nav";
import { ThemeToggle } from "@/components/theme-toggle";

const LINKS = [
  { href: "/browse", children: "Browse" },
  { href: "/list", children: "My List", className: "max-md:hidden" },
  {
    href: "/discover",
    children: (
      <>
        Discover
        <Suspense>
          <RecReadyDot />
        </Suspense>
      </>
    ),
    className: "max-md:hidden",
  },
];

/**
 * The top bar, one row at every width (DESIGN.md, Navigation). On phones a guest keeps Browse here;
 * signed in, the tab bar carries the nav and globals.css hides this one (data-top-nav).
 */
export function SiteHeader() {
  return (
    <header
      data-site-header
      className="bg-canvas border-hairline sticky top-0 z-10 border-b"
    >
      <div className="mx-auto flex h-14 max-w-screen-2xl items-center gap-x-2 px-4 md:gap-x-4 md:px-6">
        <Link
          href="/"
          className="mr-auto min-h-11 content-center font-semibold tracking-tight md:mr-0"
        >
          <Wordmark className="h-8 w-auto" />
        </Link>
        <nav aria-label="Main" data-top-nav className="flex md:flex-1">
          {/* NavLink reads the pathname, which only exists at request time: it streams in (cacheComponents). */}
          <Suspense
            fallback={LINKS.map((link) => (
              <NavItem key={link.href} {...link} current={false} />
            ))}
          >
            {LINKS.map((link) => (
              <NavLink key={link.href} {...link} />
            ))}
          </Suspense>
        </nav>
        <SearchPalette debounceMs={config.search.debounceMs} />
        {/* Phones have no toggle (no room in the top bar): they follow the system theme. */}
        <div className="hidden md:block">
          <ThemeToggle labels="hidden" />
        </div>
        {/* The session is per request: the account corner streams in behind the static shell. */}
        <Suspense fallback={<span className="inline-block size-11" />}>
          <AccountNav />
        </Suspense>
      </div>
    </header>
  );
}
