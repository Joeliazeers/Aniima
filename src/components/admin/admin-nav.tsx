"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "@/components/ui/cx";

const SECTIONS = [
  { href: "/admin", label: "Dashboard" },
  { href: "/admin/media", label: "Media" },
  { href: "/admin/quick-add", label: "Quick add" },
  { href: "/admin/bulk", label: "Bulk import" },
  { href: "/admin/jobs", label: "Jobs" },
  { href: "/admin/duplicates", label: "Duplicates" },
  { href: "/admin/custom", label: "Custom entries" },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/audit", label: "Audit log" },
];

/** The admin sub-nav (DESIGN.md "Admin"): the longest matching section is current, so /admin is exact. */
export function AdminNav() {
  const pathname = usePathname();
  const current = SECTIONS.filter(
    ({ href }) => pathname === href || pathname.startsWith(`${href}/`),
  ).at(-1)?.href;
  return (
    <nav
      aria-label="Admin"
      className="border-hairline -mx-4 mt-4 flex overflow-x-auto border-b px-4 md:mx-0 md:px-0"
    >
      {SECTIONS.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          aria-current={href === current ? "page" : undefined}
          className={cx(
            "-mb-px inline-flex min-h-11 shrink-0 items-center border-b-2 px-3 text-sm font-medium whitespace-nowrap",
            href === current
              ? "border-ink text-ink"
              : "text-ink-subtle hover:text-ink border-transparent",
          )}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
