import type { ReactNode } from "react";
import { cx } from "@/components/ui/cx";
import type { EntryFields, MediaTotals } from "@/server/list/rules";
import { STATUS_ICON, progressText, statusLabel, unitLabel } from "./status";

// DESIGN.md media-card "In the user's list": a scrim band across the cover's bottom, a 3px stripe in the
// status hue, the status icon and (Watching/Reading) the progress. `children` sits at its right end ("+1").

const STRIPE = {
  current: "border-ribbon-current",
  planning: "border-ribbon-planning",
  completed: "border-ribbon-completed",
  paused: "border-ribbon-paused",
  dropped: "border-ribbon-dropped",
} as const;

export function EntryRibbon({
  entry,
  media,
  children,
}: {
  entry: EntryFields;
  media: MediaTotals;
  children?: ReactNode;
}) {
  const unit = unitLabel(media.kind).toLowerCase();
  const total = media.total ?? entry.totalOverride;
  const Icon = STATUS_ICON[entry.status];
  const current = entry.status === "current";
  return (
    <div
      className={cx(
        "bg-scrim text-on-scrim absolute inset-x-0 bottom-0 flex h-11 items-center gap-1.5 border-t-[3px] pl-2 text-xs font-medium",
        STRIPE[entry.status],
      )}
    >
      <span className="flex min-w-0 flex-1 items-center gap-1.5">
        <span className="sr-only">
          {current
            ? `${statusLabel("current", media.kind)}, ${unit} ${String(entry.progress)}${total === null ? "" : ` of ${String(total)}`}`
            : statusLabel(entry.status, media.kind)}
        </span>
        <Icon className="size-3.5 shrink-0" />
        <span aria-hidden className="truncate tabular-nums">
          {current
            ? progressText(entry.progress, total)
            : statusLabel(entry.status, media.kind)}
        </span>
      </span>
      {children}
    </div>
  );
}
