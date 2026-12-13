import type { ReactNode } from "react";
import { config } from "@/config";
import { AdminNav } from "./admin-nav";

/** Every /admin page: the title, the sub-nav, then the page. The page guards itself (requireAdmin). */
export function AdminShell({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto max-w-screen-2xl px-4 py-6 md:px-6">
      <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
      <AdminNav />
      <div className="mt-8">{children}</div>
    </main>
  );
}

/** One titled block of a page; blocks sit 48px apart (DESIGN.md "Whitespace Philosophy"). */
export function AdminSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="grid gap-3">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      {children}
    </section>
  );
}

/** Dense admin tables: a surface-1 panel that scrolls sideways on phones rather than squeezing; give it
 * tabIndex={0} so keyboard users can scroll it too (axe scrollable-region-focusable). */
export const TABLE_PANEL =
  "bg-surface-1 border-hairline overflow-x-auto rounded-lg border";
export const TABLE = "w-full text-left text-sm tabular-nums";
export const TH =
  "text-ink-subtle border-hairline border-b px-3 py-2 text-xs font-normal whitespace-nowrap";
export const TD = "border-hairline border-b px-3 py-2 whitespace-nowrap";
export const PAGE_LINK =
  "bg-surface-1 border-border-control inline-flex min-h-11 items-center rounded-md border px-4 text-sm font-medium hover:bg-surface-2";

export const adminTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: config.timezone,
  dateStyle: "medium",
  timeStyle: "short",
});
