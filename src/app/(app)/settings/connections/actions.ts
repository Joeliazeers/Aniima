"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { config } from "@/config";
import { nodeEnv } from "@/lib/env";
import { requireUser } from "@/server/auth/guards";
import { MAL_LINK_COOKIE } from "@/server/mal/cookie";
import { newLinkRequest, unlink } from "@/server/mal/link";
import { startImport, type StartResult } from "@/server/mal/import";
import { startSync, type SyncStartResult } from "@/server/mal/sync";
import { z } from "zod";

// MAL linking (docs/plan/03, "Linking"). No input to parse: the session says who links.

/** Step 2–3: state + verifier into a short-lived httpOnly cookie, then off to MAL. */
export async function startMalLink() {
  await requireUser();
  const { state, verifier, url } = newLinkRequest();
  (await cookies()).set(MAL_LINK_COOKIE, JSON.stringify({ state, verifier }), {
    httpOnly: true,
    sameSite: "lax", // MAL's redirect back is a top-level GET: lax cookies come along.
    secure: nodeEnv() === "production",
    path: "/api/mal",
    maxAge: config.mal.linkCookieMaxAgeSeconds,
  });
  redirect(url);
}

export async function unlinkMal() {
  const user = await requireUser();
  await unlink(user.id);
  refresh();
}

export interface ImportFormState {
  result?: StartResult;
}

/** MAL usernames: 2–16 letters, digits, _ or - (MAL's sign-up rule). */
const MAL_USERNAME = /^[A-Za-z0-9_-]{2,16}$/;
/** AniList usernames: 2–20 letters, digits or _ (AniList's sign-up rule). */
const ANILIST_USERNAME = /^[A-Za-z0-9_]{2,20}$/;

const importForm = z.discriminatedUnion("source", [
  z.object({ source: z.literal("linked") }),
  z.object({
    source: z.literal("username"),
    username: z.string().trim().regex(MAL_USERNAME),
  }),
  z.object({
    source: z.literal("anilist"),
    username: z.string().trim().regex(ANILIST_USERNAME),
  }),
  z.object({
    source: z.literal("xml"),
    file: z
      .instanceof(File)
      .refine((f) => f.size > 0 && f.size <= config.mal.xmlMaxBytes),
  }),
]);

/** Import (docs/plan/03): Zod -> requireUser() -> startImport; the worker does the rest. */
export async function importFromMal(
  _previous: ImportFormState,
  form: FormData,
): Promise<ImportFormState> {
  const parsed = importForm.safeParse(Object.fromEntries(form));
  if (!parsed.success)
    return {
      result: {
        ok: false,
        error: form.get("source") === "xml" ? "bad_file" : "bad_username",
      },
    };
  const user = await requireUser();
  const input = parsed.data;
  const result = await startImport(
    user.id,
    input.source === "xml"
      ? { source: "xml", file: new Uint8Array(await input.file.arrayBuffer()) }
      : input,
  );
  refresh();
  return { result };
}

export interface SyncFormState {
  result?: SyncStartResult;
}

const syncForm = z.discriminatedUnion("phase", [
  z.object({ phase: z.literal("preview") }),
  z.object({
    phase: z.literal("apply"),
    policy: z.enum(["newer_wins", "local_wins"]),
  }),
]);

/** Sync to MAL (docs/plan/03): a dry-run preview first, then the apply with the chosen policy. */
export async function syncToMal(
  _previous: SyncFormState,
  form: FormData,
): Promise<SyncFormState> {
  const params = syncForm.parse(Object.fromEntries(form));
  const user = await requireUser();
  const result = await startSync(user.id, params);
  refresh();
  return { result };
}
