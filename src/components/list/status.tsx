import type { ComponentType, SVGProps } from "react";
import {
  BookmarkIcon,
  CheckIcon,
  CircleXIcon,
  PauseIcon,
  PlayIcon,
} from "@/components/ui/icons";
import type { ListError, ListStatus, MediaTotals } from "@/server/list/rules";

// Status vocabulary for every list control (DESIGN.md, Status and Semantic): icon + kind-aware label.

type Kind = MediaTotals["kind"];

export function statusLabel(status: ListStatus, kind: Kind) {
  switch (status) {
    case "current":
      return kind === "anime" ? "Watching" : "Reading";
    case "planning":
      return kind === "anime" ? "Plan to watch" : "Plan to read";
    case "completed":
      return "Completed";
    case "paused":
      return "Paused";
    case "dropped":
      return "Dropped";
  }
}

export const STATUS_ICON: Record<
  ListStatus,
  ComponentType<SVGProps<SVGSVGElement>>
> = {
  current: PlayIcon,
  planning: BookmarkIcon,
  completed: CheckIcon,
  paused: PauseIcon,
  dropped: CircleXIcon,
};

/** Text color per status, on page surfaces (theme-aware hues). */
export const STATUS_TEXT: Record<ListStatus, string> = {
  current: "text-status-watching",
  planning: "text-status-plan",
  completed: "text-status-completed",
  paused: "text-status-paused",
  dropped: "text-status-dropped",
};

/** "Episode" or "Chapter", for announcements and toasts. */
export const unitLabel = (kind: Kind) =>
  kind === "anime" ? "Episode" : "Chapter";

/** "7 / 12", or "7 / ?" while the total is unknown. */
export const progressText = (progress: number, total: number | null) =>
  `${String(progress)} / ${total === null ? "?" : String(total)}`;

export const ERROR_MESSAGE: Record<ListError, string> = {
  not_found: "That title isn't available any more.",
  needs_total: "Set the last episode or chapter first.",
  progress_over_total: "That's past the last episode or chapter.",
  not_repeatable: "Only a completed title can be started again.",
};
