"use server";

import { refresh, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/server/auth/guards";
import { parseMediaRef } from "@/server/admin/media-ref";
import {
  saveQuickAdd as saveQuickAddRecord,
  startQuickAdd,
  type SaveQuickAddResult,
  type StartQuickAddResult,
} from "@/server/admin/quick-add";
import {
  mediaFormValues,
  mediaInput,
  type MediaField,
} from "@/server/admin/media/input";
import {
  createMedia,
  deleteMedia as deleteMediaRow,
  type SaveMediaResult,
  updateMedia,
} from "@/server/admin/media/service";
import { retryFailedJob } from "@/server/admin/service";
import {
  bulkImport as bulkImportRows,
  mergeDuplicates,
  promoteCustom,
  runAdminJob,
  type BulkResult,
} from "@/server/admin/tools/service";
import { config } from "@/config";
import {
  disableUser,
  enableUser,
  resetCooldown,
  resetPassword,
  type UserActionResult,
} from "@/server/admin/users/service";

// Admin actions: Zod -> requireAdmin() -> one service call (CLAUDE.md). tests/unit/admin-actions.test.ts
// fails the build when an exported action here doesn't call requireAdmin().

const retryInput = z.object({ id: z.uuid() });

/** Dashboard → Failed jobs → Retry. A job already retried or gone just drops off the refreshed list. */
export async function retryJob(form: FormData) {
  const parsed = retryInput.safeParse({ id: form.get("id") });
  if (!parsed.success) return;
  const admin = await requireAdmin();
  await retryFailedJob(admin.id, parsed.data.id);
  refresh();
}

const quickAddInput = z.object({
  ref: z.string().max(500),
  provider: z.enum(["anilist", "mal"]),
  kind: z.enum(["anime", "manga"]),
});

export type QuickAddFormState =
  | { result?: StartQuickAddResult | { ok: false; error: "unreadable" } }
  | undefined;

/** Quick add → Fetch: parse the URL or ID, then queue the worker's fetch. The page polls the job. */
export async function fetchQuickAdd(
  _previous: QuickAddFormState,
  form: FormData,
): Promise<QuickAddFormState> {
  const parsed = quickAddInput.safeParse(Object.fromEntries(form));
  const ref = parsed.success
    ? parseMediaRef(parsed.data.ref, parsed.data)
    : null;
  if (!ref) return { result: { ok: false, error: "unreadable" } };
  const admin = await requireAdmin();
  const result = await startQuickAdd(admin.id, ref);
  refresh();
  return { result };
}

export type SaveFormState = { result?: SaveQuickAddResult } | undefined;

/** Quick add → Add to catalog: import the fetched record, then expire the catalog caches (06: browse). */
export async function saveQuickAdd(
  _previous: SaveFormState,
  form: FormData,
): Promise<SaveFormState> {
  const parsed = z.coerce
    .number()
    .int()
    .positive()
    .safeParse(form.get("jobId"));
  if (!parsed.success) return { result: { ok: false, error: "gone" } };
  const admin = await requireAdmin();
  const result = await saveQuickAddRecord(admin.id, parsed.data);
  // updateTag, not revalidateTag(…, "max"): the new title must show on the very next /browse request.
  if (result.ok) {
    updateTag("catalog");
    updateTag(`media:${String(result.mediaId)}`);
  }
  refresh();
  return { result };
}

const mediaId = z.coerce.number().int().positive();

const FIELD_MESSAGE: Partial<Record<MediaField, string>> = {
  titleRomaji: "Give the romaji title (up to 300 characters).",
  seasonYear: "A year from 1900 to 2100.",
  startYear: "A year from 1900 to 2100.",
  startDate: "A real date.",
  endDate: "A real date.",
  episodes: "A whole number from 1.",
  durationMin: "Whole minutes from 1.",
  chapters: "A whole number from 1.",
  volumes: "A whole number from 1.",
  coverUrl:
    "An https link on an image host the catalog uses (AniList, MAL, …).",
  bannerUrl:
    "An https link on an image host the catalog uses (AniList, MAL, …).",
};

export type MediaFormState =
  | {
      fieldErrors?: Partial<Record<MediaField, string>>;
      result?: SaveMediaResult;
    }
  | undefined;

/** Media form → Save (create or edit): Zod -> requireAdmin -> one service call, then expire the caches. */
export async function saveMedia(
  _previous: MediaFormState,
  form: FormData,
): Promise<MediaFormState> {
  const parsed = mediaInput.safeParse(mediaFormValues(form));
  const id = form.get("id") ? mediaId.safeParse(form.get("id")) : undefined;
  if (!parsed.success || id?.success === false) {
    const fieldErrors: Partial<Record<MediaField, string>> = {};
    for (const issue of parsed.error?.issues ?? []) {
      const field = issue.path[0] as MediaField;
      fieldErrors[field] ??=
        issue.code === "custom"
          ? issue.message
          : (FIELD_MESSAGE[field] ?? "Check this field.");
    }
    return { fieldErrors };
  }
  const admin = await requireAdmin();
  const result = id
    ? await updateMedia(admin.id, id.data, parsed.data)
    : await createMedia(admin.id, parsed.data);
  if (!result.ok) return { result };
  updateTag("catalog");
  updateTag(`media:${String(result.id)}`);
  if (!id) redirect(`/admin/media/${String(result.id)}?created=1`);
  refresh();
  return { result };
}

export type DeleteMediaState = { listed?: number; gone?: true } | undefined;

/** Media form → Delete title (confirmed in the form). A listed title stays; the count says why. */
export async function deleteMedia(
  _previous: DeleteMediaState,
  form: FormData,
): Promise<DeleteMediaState> {
  const id = mediaId.safeParse(form.get("id"));
  if (!id.success) return { gone: true };
  const admin = await requireAdmin();
  const outcome = await deleteMediaRow(admin.id, id.data);
  if (!outcome) return { gone: true };
  if (!outcome.deleted) return { listed: outcome.listed };
  updateTag("catalog");
  updateTag(`media:${String(id.data)}`);
  redirect("/admin/media?deleted=1");
}

const userInput = z.object({
  userId: z.string().min(1).max(100),
  op: z.enum(["disable", "enable", "reset_password", "reset_cooldown"]),
});
const USER_OPS = {
  disable: disableUser,
  enable: enableUser,
  reset_password: resetPassword,
  reset_cooldown: resetCooldown,
};

export type UserActionState = { result?: UserActionResult } | undefined;

/** Users → a row's action. A reset password comes back once, in this response only. */
export async function userAction(
  _previous: UserActionState,
  form: FormData,
): Promise<UserActionState> {
  const parsed = userInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { result: { ok: false, error: "not_found" } };
  const admin = await requireAdmin();
  const result = await USER_OPS[parsed.data.op](admin.id, parsed.data.userId);
  refresh();
  return { result };
}

// ---- Phase 7b: jobs, duplicates, custom entries, bulk import ----

export type ToolState = { ok: boolean; message: string } | undefined;

const jobInput = z.object({ name: z.string().max(60) });
const JOB_ERROR = {
  unknown: "That job is not on the list.",
  dev: "Importers only run on the server (CLAUDE.md: never full-scale against the dev DB).",
  unavailable: "The worker is not reachable. Is it running?",
};

/** Jobs → Run: queue one catalog job. A job already queued or running is reported, not doubled. */
export async function runJob(
  _previous: ToolState,
  form: FormData,
): Promise<ToolState> {
  const parsed = jobInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: JOB_ERROR.unknown };
  const admin = await requireAdmin();
  const result = await runAdminJob(admin.id, parsed.data.name);
  refresh();
  if (!result.ok) return { ok: false, message: JOB_ERROR[result.error] };
  return {
    ok: true,
    message: result.queued
      ? "Queued. Progress shows on the dashboard."
      : "Already queued or running.",
  };
}

const idList = z
  .string()
  .regex(/^\d+(,\d+)*$/)
  .transform((v) => v.split(",").map(Number));
const mergeInput = z.object({ keepId: mediaId, dropIds: idList });
const MERGE_ERROR = {
  not_found: "One of the titles is already gone. Reload the page.",
  kind_mismatch: "An anime and a manga can't be merged.",
  keep_private: "The title to keep must be public.",
  same: "Pick two different titles.",
};

/** Duplicates / Custom entries → merge: every `dropIds` title folds into `keepId` (lists, IDs, links). */
export async function mergeMedia(
  _previous: ToolState,
  form: FormData,
): Promise<ToolState> {
  const parsed = mergeInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ok: false, message: MERGE_ERROR.not_found };
  const admin = await requireAdmin();
  const result = await mergeDuplicates(
    admin.id,
    parsed.data.keepId,
    parsed.data.dropIds,
  );
  if (result.ok) {
    updateTag("catalog");
    updateTag(`media:${String(parsed.data.keepId)}`);
    for (const id of parsed.data.dropIds) updateTag(`media:${String(id)}`);
  }
  refresh();
  if (!result.ok) return { ok: false, message: MERGE_ERROR[result.error] };
  return {
    ok: true,
    message: `Merged. ${String(result.moved)} list entries moved${
      result.dropped
        ? `, ${String(result.dropped)} dropped (user had both)`
        : ""
    }.`,
  };
}

/** Custom entries → Promote: a user's private title joins the public catalog. */
export async function promoteMedia(
  _previous: ToolState,
  form: FormData,
): Promise<ToolState> {
  const id = mediaId.safeParse(form.get("id"));
  if (!id.success) return { ok: false, message: "No such custom title." };
  const admin = await requireAdmin();
  const done = await promoteCustom(admin.id, id.data);
  if (done) {
    updateTag("catalog");
    updateTag(`media:${String(id.data)}`);
  }
  refresh();
  return done
    ? { ok: true, message: "Promoted. It is public now." }
    : { ok: false, message: "That title is not a custom entry any more." };
}

export type BulkFormState = { result: BulkResult; commit: boolean } | undefined;

const bulkInput = z.object({
  data: z.string().max(config.admin.bulkMaxBytes),
  intent: z.enum(["preview", "commit"]),
});

/** Bulk import → Preview or Import: the pasted text, or the uploaded file when one is chosen. */
export async function bulkImport(
  _previous: BulkFormState,
  form: FormData,
): Promise<BulkFormState> {
  const file = form.get("file");
  const text =
    file instanceof File &&
    file.size > 0 &&
    file.size <= config.admin.bulkMaxBytes
      ? await file.text()
      : form.get("data");
  const parsed = bulkInput.safeParse({
    data: text,
    intent: form.get("intent"),
  });
  if (!parsed.success)
    return {
      commit: false,
      result: { ok: false, message: "Paste text or choose a smaller file." },
    };
  const admin = await requireAdmin();
  const commit = parsed.data.intent === "commit";
  const result = await bulkImportRows(admin.id, parsed.data.data, commit);
  if (result.ok && result.created) {
    updateTag("catalog");
    refresh();
  }
  return { result, commit };
}
