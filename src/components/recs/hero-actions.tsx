"use client";

import Link from "next/link";
import { StatusSelect } from "@/components/list/status-select";
import { statusLabel } from "@/components/list/status";
import { useListEntry } from "@/components/list/use-list-entry";
import { ListEntrySheet } from "@/components/list/list-entry-sheet";
import type { ListState } from "@/server/list/service";
import { useState } from "react";

/** The hero's one primary action, "Plan to watch" / "Plan to read"; once listed, the status menu. */
export function HeroActions({
  mediaId,
  title,
  href,
  state,
}: {
  mediaId: number;
  title: string;
  href: string;
  state: ListState;
}) {
  const list = useListEntry(mediaId, title, state);
  const [editing, setEditing] = useState(false);
  const { entry, media } = list;
  return (
    <div className="flex flex-wrap gap-3">
      {entry ? (
        <StatusSelect
          title={title}
          kind={media.kind}
          status={entry.status}
          onStatus={(status) => {
            if (list.change({ type: "status", status }) === "needs_total")
              setEditing(true);
          }}
          onEdit={() => {
            setEditing(true);
          }}
          onRemove={list.remove}
        />
      ) : (
        <button
          type="button"
          onClick={() => {
            list.change({ type: "status", status: "planning" });
          }}
          className="bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-pressed h-11 rounded-md px-3.5 text-sm font-medium transition-colors duration-120 ease-out motion-reduce:transition-none"
        >
          {statusLabel("planning", media.kind)}
        </button>
      )}
      <Link
        href={href}
        className="bg-surface-1 border-border-control hover:bg-surface-2 inline-flex h-11 items-center rounded-md border px-3.5 text-sm font-medium"
      >
        Open<span className="sr-only"> {title}</span>
      </Link>
      {editing && (
        <ListEntrySheet
          title={title}
          list={list}
          onClose={() => {
            setEditing(false);
          }}
        />
      )}
    </div>
  );
}
