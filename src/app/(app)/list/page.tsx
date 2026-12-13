import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { ListEntries } from "@/components/list/list-entries";
import { ListFilters } from "@/components/list/list-filters";
import { ListPager } from "@/components/list/list-pager";
import { rowGrid } from "@/components/list/row-grid";
import { STATUS_ICON, statusLabel } from "@/components/list/status";
import { BookmarkIcon } from "@/components/ui/icons";
import { config } from "@/config";
import { requireUser } from "@/server/auth/guards";
import { parseListParams } from "@/server/list/list-params";
import {
  listHref,
  listQueryString,
  type ListQuery,
  type ListSort,
} from "@/server/list/list-query";
import { getListView, listPage } from "@/server/list/service";

export const metadata: Metadata = { title: "My list · aniima" };

export default function ListPage({ searchParams }: PageProps<"/list">) {
  return (
    <main className="mx-auto max-w-screen-2xl px-4 py-6 md:px-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h1 className="text-2xl font-semibold tracking-tight">My list</h1>
        <Link
          href="/list/custom"
          className="text-link inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline"
        >
          Can&apos;t find a title? Add it yourself
        </Link>
      </div>
      <Suspense fallback={<ListSkeleton />}>
        <ListView searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function ListView({
  searchParams,
}: {
  searchParams: PageProps<"/list">["searchParams"];
}) {
  const user = await requireUser();
  const { query, after } = parseListParams(await searchParams);
  const [{ rows, nextCursor, counts }, view] = await Promise.all([
    listPage(user.id, query, after),
    getListView(user.id),
  ]);
  const showStatus = query.status === "all";
  return (
    <div className="mt-4">
      <ListFilters
        query={query}
        counts={Object.fromEntries(counts)}
        view={view}
        debounceMs={config.search.debounceMs}
      />
      {rows.length === 0 ? (
        <EmptyList query={query} />
      ) : (
        <ListPager
          // A new filter starts from its first page.
          key={`${listQueryString(query)}|${view}`}
          params={Object.fromEntries(
            new URLSearchParams(listQueryString(query)),
          )}
          cursor={nextCursor}
          view={view}
          label={`Your ${query.kind} list`}
          header={<HeaderRow query={query} showStatus={showStatus} />}
        >
          <ListEntries rows={rows} view={view} showStatus={showStatus} />
        </ListPager>
      )}
    </div>
  );
}

/** Column headers, desktop only. A sortable header is a link: it sorts by that column, and a second click reverses it. */
function HeaderRow({
  query,
  showStatus,
}: {
  query: ListQuery;
  showStatus: boolean;
}) {
  const columns: [string, ListSort | null, string?][] = [
    ["Cover", null, "sr-only"],
    ["Title", "title"],
    ...(showStatus ? [["Status", null] as [string, null]] : []),
    ["Progress", "progress"],
    ["Score", "score", "block text-right"],
    ["Type", null],
    ["Season", null],
    ["Updated", "updated"],
    ["Actions", null, "sr-only"],
  ];
  const ascending = (query.sort === "title") !== query.reverse;
  return (
    <div role="rowgroup" className="max-lg:hidden">
      <div
        role="row"
        className={`${rowGrid(showStatus)} border-hairline bg-canvas sticky top-(--sticky-top) z-[5] mt-4 h-10 border-b`}
      >
        {columns.map(([label, key, className]) => (
          <div
            key={label}
            role="columnheader"
            aria-sort={
              key === query.sort
                ? ascending
                  ? "ascending"
                  : "descending"
                : undefined
            }
            className="text-ink-subtle text-xs"
          >
            {/* The cell stays in the grid; only an unseen label is visually hidden. */}
            {key ? (
              <Link
                href={listHref({
                  ...query,
                  sort: key,
                  reverse: key === query.sort ? !query.reverse : false,
                })}
                className={`hover:text-ink inline-flex h-10 items-center gap-1 ${className ?? ""}`}
              >
                {label}
                {key === query.sort && (
                  <span aria-hidden="true">{ascending ? "↑" : "↓"}</span>
                )}
              </Link>
            ) : (
              <span className={className}>{label}</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/** DESIGN.md empty-state: icon, heading, one sentence, exactly one action. */
function EmptyList({ query }: { query: ListQuery }) {
  const browse = query.kind === "manga" ? "/browse?kind=manga" : "/browse";
  const filtered = query.q !== "";
  const Icon =
    query.status === "all" ? BookmarkIcon : STATUS_ICON[query.status];
  const what =
    query.status === "all"
      ? `Your ${query.kind} list is empty`
      : `Nothing under ${statusLabel(query.status, query.kind)}`;
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      {query.status === "all" && !filtered ? (
        <Image
          src="/mascot/pair.webp"
          alt=""
          width={480}
          height={450}
          className="h-auto w-40"
        />
      ) : (
        <Icon className="text-ink-subtle size-12" />
      )}
      <h2 className="mt-4 text-lg font-semibold">
        {filtered ? `No titles match “${query.q}”` : what}
      </h2>
      <p className="text-ink-muted mt-1">
        {filtered
          ? "Try another word, or clear the filter."
          : query.status === "current"
            ? "Nothing on the go. This season has a few good ones."
            : "Titles you add from Browse or a detail page show up here."}
      </p>
      <Link
        href={filtered ? listHref({ ...query, q: "" }) : browse}
        className="bg-surface-1 border-border-control hover:bg-surface-2 mt-5 inline-flex min-h-11 items-center rounded-md border px-4 text-sm font-medium"
      >
        {filtered ? "Clear the filter" : `Browse ${query.kind}`}
      </Link>
    </div>
  );
}

/** Matches the filters and the first rows, so nothing shifts when the list arrives (CLS, docs/plan/07). */
function ListSkeleton() {
  const bar = "bg-surface-2 rounded-xs motion-safe:animate-pulse";
  return (
    <div aria-busy className="mt-4 grid gap-4">
      <div className={`${bar} h-11 w-40`} />
      <div className={`${bar} h-11 w-full max-w-xl`} />
      <div className={`${bar} h-11 w-full max-w-md`} />
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className={`${bar} h-24 lg:h-12`} />
      ))}
    </div>
  );
}
