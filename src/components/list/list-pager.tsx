"use client";

import { Fragment, useState, useTransition, type ReactNode } from "react";
import { loadMoreList } from "@/app/(app)/list/load-more";
import { SpinnerIcon } from "@/components/ui/icons";
import type { ListView } from "@/server/list/service";
import { useListFeedback } from "./list-feedback";

/**
 * The list's container and "Load more" (04 §4.3): appends the next keyset page after the first one
 * the server rendered (`children`). In the table view it is the ARIA table; the button stays outside.
 */
export function ListPager({
  params,
  cursor,
  view,
  label,
  header,
  children,
}: {
  /** The page's canonical search params; the cursor is added per request. */
  params: Record<string, string>;
  cursor: string | null;
  view: ListView;
  label: string;
  header: ReactNode;
  children: ReactNode;
}) {
  const [pages, setPages] = useState<ReactNode[]>([]);
  const [next, setNext] = useState<string | null>(cursor);
  // A mutation re-renders page 1; if its boundary moved, appended pages would duplicate or skip rows.
  const [boundary, setBoundary] = useState(cursor);
  if (cursor !== boundary) {
    setBoundary(cursor);
    setPages([]);
    setNext(cursor);
  }
  const [pending, startTransition] = useTransition();
  const { failed } = useListFeedback();

  const load = () => {
    if (!next) return;
    startTransition(async () => {
      try {
        const page = await loadMoreList({
          params: { ...params, after: next },
          view,
        });
        setPages((p) => [...p, page.rows]);
        setNext(page.nextCursor);
      } catch {
        failed("Couldn't load more. Check your connection.", load);
      }
    });
  };

  const table = view === "table";
  return (
    <>
      <div
        role={table ? "table" : undefined}
        aria-label={table ? label : undefined}
      >
        {table && header}
        {children}
        {pages.map((page, i) => (
          // Pages never reorder; the index is their identity.
          <Fragment key={i}>{page}</Fragment>
        ))}
      </div>
      {next && (
        <div className="mt-6 flex justify-center">
          <button
            type="button"
            onClick={load}
            aria-busy={pending}
            className="bg-surface-1 border-border-control hover:bg-surface-2 inline-flex h-11 items-center gap-2 rounded-md border px-4 text-sm font-medium aria-busy:cursor-progress"
          >
            {pending && <SpinnerIcon className="size-4 animate-spin" />}
            Load more
          </button>
        </div>
      )}
    </>
  );
}
