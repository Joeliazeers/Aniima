import type { MediaKind } from "@/server/providers/types";
import type { AnilistStatus } from "@/server/providers/anilist/user-list";
import type { MalStatus } from "@/server/providers/mal/user-list";
import type { ListStatus } from "@/server/list/rules";

// MAL <-> local status, in exactly one module (docs/plan/01 rule 7, docs/plan/03 "Status map"). AniList's
// words map one way only (import): there is no sync back to AniList.

const TO_LOCAL: Record<MalStatus, ListStatus> = {
  watching: "current",
  reading: "current",
  completed: "completed",
  on_hold: "paused",
  dropped: "dropped",
  plan_to_watch: "planning",
  plan_to_read: "planning",
};

const TO_MAL: Record<MediaKind, Record<ListStatus, MalStatus>> = {
  anime: {
    current: "watching",
    completed: "completed",
    paused: "on_hold",
    dropped: "dropped",
    planning: "plan_to_watch",
  },
  manga: {
    current: "reading",
    completed: "completed",
    paused: "on_hold",
    dropped: "dropped",
    planning: "plan_to_read",
  },
};

export const malToLocal = (status: MalStatus): ListStatus => TO_LOCAL[status];
export const localToMal = (kind: MediaKind, status: ListStatus): MalStatus =>
  TO_MAL[kind][status];

const ANILIST_TO_LOCAL: Record<AnilistStatus, ListStatus> = {
  CURRENT: "current",
  REPEATING: "current",
  COMPLETED: "completed",
  PAUSED: "paused",
  DROPPED: "dropped",
  PLANNING: "planning",
};

export const anilistToLocal = (status: AnilistStatus): ListStatus =>
  ANILIST_TO_LOCAL[status];
