"use server";

import { refresh, updateTag } from "next/cache";
import { z } from "zod";
import { config } from "@/config";
import { requireUser } from "@/server/auth/guards";
import { LIST_STATUSES } from "@/server/list/rules";
import { profileTag } from "@/server/profile/service";
import {
  changeEntry,
  removeEntry,
  restoreEntry,
  setListView,
  type ChangeResult,
  type EntryFields,
  type RestoreResult,
} from "@/server/list/service";

// Every list mutation (docs/plan/04 §4.3): Zod → requireUser() → one service call → refresh().
// The list itself is never cached, so refresh() re-renders the route; the cached profile stats are expired by tag.

const count = z.int32().nonnegative();
const status = z.enum(LIST_STATUSES);
const score = z
  .int()
  .min(config.list.scoreMin)
  .max(config.list.scoreMax)
  .nullable();
const day = z.iso.date().nullable();
const notes = z.string().max(config.list.notesMaxLength).nullable();
const mediaId = z.int().positive();

/** The editor's fields; an Undo snapshot adds the "is rewatching now" flag. */
const fields = z.object({
  status,
  progress: count,
  progressVolumes: count,
  totalOverride: z.int32().positive().nullable(),
  score,
  repeatCount: z.int().nonnegative().max(config.list.repeatCountMax),
  startedAt: day,
  finishedAt: day,
  notes,
});

const changeSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("status"),
    status,
    totalOverride: z.int32().positive().optional(),
  }),
  z.object({ type: z.literal("progress"), progress: count }),
  z.object({ type: z.literal("progressVolumes"), progressVolumes: count }),
  z.object({ type: z.literal("startRepeat") }),
  fields.extend({ type: z.literal("edit") }),
]);

const snapshotSchema = fields.extend({
  isRepeating: z.boolean(),
}) satisfies z.ZodType<EntryFields>;

export async function changeListEntry(input: unknown): Promise<ChangeResult> {
  const { mediaId: id, change } = z
    .object({ mediaId, change: changeSchema })
    .parse(input);
  const user = await requireUser();
  const result = await changeEntry(user.id, id, change);
  updateTag(profileTag(user.id));
  refresh();
  return result;
}

/** Undo of a change or a removal: the client sends back the `previous` it was given. */
export async function restoreListEntry(input: unknown): Promise<RestoreResult> {
  const { mediaId: id, snapshot } = z
    .object({ mediaId, snapshot: snapshotSchema.nullable() })
    .parse(input);
  const user = await requireUser();
  const result = await restoreEntry(user.id, id, snapshot);
  updateTag(profileTag(user.id));
  refresh();
  return result;
}

export async function removeListEntry(
  input: unknown,
): Promise<EntryFields | null> {
  const { mediaId: id } = z.object({ mediaId }).parse(input);
  const user = await requireUser();
  const previous = await removeEntry(user.id, id);
  updateTag(profileTag(user.id));
  refresh();
  return previous;
}

/** The table/grid choice, remembered per user (04 §4.3). */
export async function setListViewAction(input: unknown) {
  const view = z.enum(["table", "grid", "list"]).parse(input);
  const user = await requireUser();
  await setListView(user.id, view);
  refresh();
}
