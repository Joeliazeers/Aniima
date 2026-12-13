"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { FORMAT_LABEL, SEASON_LABEL } from "@/components/media/labels";
import { cx } from "@/components/ui/cx";
import { MoreIcon } from "@/components/ui/icons";
import { Menu } from "@/components/ui/menu";
import { config } from "@/config";
import { mediaPath } from "@/server/catalog/media-path";
import { progressLimit } from "@/server/list/rules";
import type { ListPageRow } from "@/server/list/service";
import { ListEntrySheet } from "./list-entry-sheet";
import { ProgressStepper } from "./progress-stepper";
import { StatusItems } from "./status-select";
import { STATUS_ICON, STATUS_TEXT, statusLabel } from "./status";
import { rowGrid } from "./row-grid";
import { useListEntry } from "./use-list-entry";
import { displayTitle } from "@/lib/display-title";

// DESIGN.md list-row (desktop table, 52px) and media-card row (phones and tablets): one DOM, two grids.
// Cells keep ARIA table roles; the visual table only exists from 1024px.

const updatedFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: config.timezone,
  month: "short",
  day: "numeric",
  year: "numeric",
});

export function ListRow({
  row,
  showStatus,
}: {
  row: ListPageRow;
  /** Under the "All" chip a status column follows the title (DESIGN.md list-row). */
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
  const season =
    card.season && card.seasonYear
      ? `${SEASON_LABEL[card.season] ?? card.season} ${String(card.seasonYear)}`
      : card.startYear
        ? String(card.startYear)
        : "";
  const type = card.format ? (FORMAT_LABEL[card.format] ?? card.format) : "";
  const Icon = STATUS_ICON[entry.status];
  const cell = "max-lg:hidden text-ink-muted tabular-nums text-sm";

  return (
    <div
      role="row"
      className={cx(
        rowGrid(showStatus),
        "border-hairline min-h-30 border-b py-3 lg:min-h-13 lg:py-1.5",
      )}
    >
      <div role="cell" className="row-span-2 lg:row-span-1">
        <div
          className="bg-surface-2 relative aspect-[2/3] w-16 overflow-hidden rounded-sm lg:w-8"
          style={
            card.coverColor ? { backgroundColor: card.coverColor } : undefined
          }
        >
          {card.coverUrl && (
            <Image
              src={card.coverUrl}
              alt=""
              fill
              sizes="(min-width:1024px) 32px, 64px"
              className="object-cover"
            />
          )}
        </div>
      </div>
      <div role="cell" className="min-w-0 self-start lg:self-center">
        {card.visibility === "private" ? (
          // Custom titles have no detail page (docs/plan/06: private media is not found there).
          <span
            title={displayTitle(card)}
            className="line-clamp-2 text-sm font-medium lg:line-clamp-1"
          >
            {displayTitle(card)}{" "}
            <span className="bg-surface-2 text-ink-muted rounded-xs px-1.5 py-0.5 text-xs font-normal">
              Custom
            </span>
          </span>
        ) : (
          <Link
            href={mediaPath(card)}
            title={displayTitle(card)}
            className="line-clamp-2 text-sm font-medium hover:underline lg:line-clamp-1"
          >
            {displayTitle(card)}
          </Link>
        )}
        <p className="text-ink-subtle mt-0.5 flex flex-wrap items-center gap-x-2 text-xs lg:hidden">
          {[type, season].filter(Boolean).join(" · ")}
          {showStatus && (
            <span className="inline-flex items-center gap-1">
              <Icon className={`size-3 ${STATUS_TEXT[entry.status]}`} />
              {statusLabel(entry.status, media.kind)}
            </span>
          )}
          {entry.score !== null && (
            <span className="tabular-nums">Score {entry.score}</span>
          )}
        </p>
      </div>
      {showStatus && (
        <div role="cell" className="max-lg:hidden">
          <span className="bg-surface-2 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs">
            <Icon className={`size-3 ${STATUS_TEXT[entry.status]}`} />
            {statusLabel(entry.status, media.kind)}
          </span>
        </div>
      )}
      <div
        role="cell"
        className="col-start-2 flex items-center justify-end gap-1 lg:col-auto lg:justify-start"
      >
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
        <div className="lg:hidden">
          <RowMenu
            title={displayTitle(card)}
            list={list}
            onEdit={() => {
              setEditing(true);
            }}
          />
        </div>
      </div>
      <div role="cell" className={cx(cell, "text-right")}>
        {entry.score ?? <span className="text-ink-tertiary">–</span>}
      </div>
      <div role="cell" className={cell}>
        {type}
      </div>
      <div role="cell" className={cell}>
        {season}
      </div>
      <div role="cell" className={cx(cell, "text-ink-subtle")}>
        {updatedFormat.format(row.updatedAt)}
      </div>
      <div role="cell" className="max-lg:hidden">
        <RowMenu
          title={displayTitle(card)}
          list={list}
          onEdit={() => {
            setEditing(true);
          }}
        />
      </div>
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

export function RowMenu({
  title,
  list,
  onEdit,
}: {
  title: string;
  list: ReturnType<typeof useListEntry>;
  onEdit: () => void;
}) {
  return (
    <Menu
      align="end"
      label={`More actions for ${title}`}
      triggerClassName="text-ink-subtle hover:text-ink hover:bg-surface-2 grid size-11 place-items-center rounded-md"
      trigger={<MoreIcon className="size-4" />}
    >
      <StatusItems
        kind={list.media.kind}
        status={list.entry?.status ?? null}
        onStatus={(status) => {
          if (list.change({ type: "status", status }) === "needs_total")
            onEdit();
        }}
        onEdit={onEdit}
        onRemove={list.remove}
      />
    </Menu>
  );
}
