"use client";

import Link from "next/link";
import { useState } from "react";
import { displayTitle } from "@/lib/display-title";
import { FORMAT_LABEL } from "@/components/media/labels";
import { mediaPath } from "@/server/catalog/media-path";
import { progressLimit } from "@/server/list/rules";
import type { ListPageRow } from "@/server/list/service";
import { ListEntrySheet } from "./list-entry-sheet";
import { RowMenu } from "./list-row";
import { ProgressStepper } from "./progress-stepper";
import { STATUS_ICON, STATUS_TEXT, statusLabel } from "./status";
import { useListEntry } from "./use-list-entry";

/** The list view: one text line per entry, no cover. */
export function ListTextRow({
  row,
  showStatus,
}: {
  row: ListPageRow;
  showStatus: boolean;
}) {
  const { card } = row;
  const list = useListEntry(card.id, displayTitle(card), {
    media: row.media,
    entry: row.entry,
  });
  const [editing, setEditing] = useState(false);
  const { entry, media } = list;
  if (!entry) return null;
  const Icon = STATUS_ICON[entry.status];
  const type = card.format ? (FORMAT_LABEL[card.format] ?? card.format) : "";
  const openEditor = () => {
    setEditing(true);
  };

  return (
    <div
      role="listitem"
      className="border-hairline flex min-h-13 flex-wrap items-center gap-x-4 gap-y-1 border-b py-1.5"
    >
      <div className="min-w-0 flex-1 basis-48">
        {card.visibility === "private" ? (
          <span className="line-clamp-1 text-sm font-medium">
            {displayTitle(card)}
          </span>
        ) : (
          <Link
            href={mediaPath(card)}
            title={displayTitle(card)}
            className="line-clamp-1 text-sm font-medium hover:underline"
          >
            {displayTitle(card)}
          </Link>
        )}
      </div>
      {showStatus && (
        <span className="text-ink-muted inline-flex items-center gap-1.5 text-xs">
          <Icon className={`size-3 ${STATUS_TEXT[entry.status]}`} />
          {statusLabel(entry.status, media.kind)}
        </span>
      )}
      <span className="text-ink-muted w-12 text-sm">{type}</span>
      <span className="text-ink-muted w-8 text-right text-sm tabular-nums">
        {entry.score ?? <span className="text-ink-tertiary">–</span>}
      </span>
      <ProgressStepper
        kind={media.kind}
        title={displayTitle(card)}
        progress={entry.progress}
        total={media.total ?? entry.totalOverride}
        max={progressLimit(entry, media)}
        onChange={(progress) => {
          list.change({ type: "progress", progress });
        }}
      />
      <RowMenu title={displayTitle(card)} list={list} onEdit={openEditor} />
      {editing && (
        <ListEntrySheet
          title={displayTitle(card)}
          list={list}
          onClose={() => {
            setEditing(false);
          }}
        />
      )}
    </div>
  );
}
