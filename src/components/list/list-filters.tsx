"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useState, useTransition } from "react";
import { setListViewAction } from "@/app/(app)/list/actions";
import { ChipChoice } from "@/components/ui/chip";
import { Segmented } from "@/components/ui/segmented";
import { Tabs } from "@/components/ui/tabs";
import {
  GridIcon,
  RowsIcon,
  SearchIcon,
  TableIcon,
} from "@/components/ui/icons";
import {
  listHref,
  type ListQuery,
  type ListSort,
  type StatusFilter,
} from "@/server/list/list-query";
import { LIST_STATUSES, type ListStatus } from "@/server/list/rules";
import type { ListView } from "@/server/list/service";
import { statusLabel } from "./status";

const SORT_LABEL: Record<ListSort, string> = {
  updated: "Last updated",
  title: "Title",
  score: "Your score",
  progress: "Progress",
  started: "Start date",
};

/** Short chip labels (plan 04: Watching/Reading · Completed · Plan · Paused · Dropped · All). */
const chipLabel = (s: ListStatus, kind: ListQuery["kind"]) =>
  s === "planning" ? "Plan" : statusLabel(s, kind);

const normalize = (q: string) => q.trim().replace(/\s+/g, " ");

/** /list's controls: every one writes the URL (router.replace), except the view, saved per user. */
export function ListFilters({
  query,
  counts,
  view,
  debounceMs,
}: {
  query: ListQuery;
  counts: Partial<Record<ListStatus, number>>;
  view: ListView;
  debounceMs: number;
}) {
  const router = useRouter();
  const id = useId();
  const [text, setText] = useState(query.q);
  const [seenQ, setSeenQ] = useState(query.q);
  // q values we sent that the URL has not caught up with: their echoes must not overwrite newer typing.
  const [sent, setSent] = useState<string[]>([]);
  const [savingView, startView] = useTransition();
  const go = (patch: Partial<ListQuery>) => {
    router.replace(listHref({ ...query, ...patch }), { scroll: false });
  };

  // The URL changed from elsewhere (Clear the filter, back button): show it. Our own echo matches `text`.
  if (query.q !== seenQ) {
    setSeenQ(query.q);
    if (query.q === sent.at(-1)) setSent([]);
    else if (query.q !== normalize(text) && !sent.includes(query.q))
      setText(query.q);
  }

  // The box keeps what was typed until the URL catches up: resetting it to the old `query.q` after the
  // debounce made the text jump back and swallowed keystrokes typed meanwhile.
  useEffect(() => {
    const q = normalize(text);
    if (q === query.q) return;
    const timer = setTimeout(() => {
      setSent((s) => [...s, q]);
      go({ q });
    }, debounceMs);
    return () => {
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fires only when the typed text changes
  }, [text]);

  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const chips = [
    ...LIST_STATUSES.map((s) => ({
      id: s,
      label: chipLabel(s, query.kind),
      count: counts[s] ?? 0,
    })),
    { id: "all", label: "All", count: total },
  ];

  return (
    <div className="grid gap-4">
      <Tabs
        label="Kind"
        items={[
          { id: "anime", label: "Anime" },
          { id: "manga", label: "Manga" },
        ]}
        value={query.kind}
        onValueChange={(kind) => {
          go({ kind: kind === "manga" ? "manga" : "anime" });
        }}
      />
      <ChipChoice
        label="Status"
        items={chips}
        value={query.status}
        onValueChange={(status) => {
          go({ status: status as StatusFilter });
        }}
      />
      <div className="flex flex-wrap items-end gap-3">
        <div className="relative min-w-48 flex-1 sm:max-w-xs">
          <label htmlFor={`${id}-q`} className="sr-only">
            Filter your list by title
          </label>
          <SearchIcon className="text-ink-subtle pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <input
            id={`${id}-q`}
            type="search"
            placeholder="Filter by title"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
            }}
            className="bg-surface-1 border-border-control h-11 w-full rounded-md border pr-3 pl-9 text-base"
          />
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor={`${id}-sort`} className="text-ink-muted text-sm">
            Sort
          </label>
          <select
            id={`${id}-sort`}
            value={query.sort}
            onChange={(e) => {
              go({ sort: e.target.value as ListSort, reverse: false });
            }}
            className="bg-surface-1 border-border-control h-11 rounded-md border px-3 text-sm"
          >
            {Object.entries(SORT_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div aria-busy={savingView} className="ml-auto">
          <Segmented
            label="View"
            items={[
              {
                id: "list",
                label: "List",
                icon: <RowsIcon className="size-5" />,
              },
              {
                id: "table",
                label: "Table",
                icon: <TableIcon className="size-5" />,
              },
              {
                id: "grid",
                label: "Grid",
                icon: <GridIcon className="size-5" />,
              },
            ]}
            labels="hidden"
            value={view}
            onValueChange={(next) => {
              startView(async () => {
                await setListViewAction(next);
              });
            }}
          />
        </div>
      </div>
    </div>
  );
}
