"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { config } from "@/config";
import { FORMATS } from "@/server/catalog/browse-query";
import { requireUser } from "@/server/auth/guards";
import {
  generateAll,
  generateSection,
  markNotInterested,
  undoNotInterested,
  saveRecPreferences,
  SECTIONS,
  type SavePreferencesResult,
} from "@/server/recs/service";

// /discover (docs/plan/05): Zod -> requireUser() -> one service call.

const SMALLINT_MAX = 32_767;
/** Far above the ~80 catalog genres; only bounds the request. */
const MAX_GENRES = 256;
const genreIds = z.array(z.int().min(1).max(SMALLINT_MAX)).max(MAX_GENRES);

const preferencesSchema = z.strictObject({
  includeGenreIds: genreIds,
  excludeGenreIds: genreIds,
  minScore: z
    .number()
    .min(0)
    .max(config.browse.scoreMax)
    .multipleOf(config.recs.minScoreStep),
  formats: z.array(z.enum([...FORMATS.anime, ...FORMATS.manga])),
  includeNsfw: z.boolean(),
});

export async function savePreferencesAction(
  input: unknown,
): Promise<SavePreferencesResult> {
  const prefs = preferencesSchema.parse(input);
  const user = await requireUser();
  const result = await saveRecPreferences(user.id, prefs);
  refresh();
  return result;
}

const sectionSchema = z.strictObject({
  section: z.enum([
    SECTIONS.anime.new,
    SECTIONS.anime.rewatch,
    SECTIONS.manga.new,
    SECTIONS.manga.rewatch,
  ]),
});

/** The UI only shows the cooldown; the claim inside generateSection is the limit (05). */
export type GenerateActionResult =
  | { ok: true }
  | { ok: false; error: "cooldown"; nextAvailableAt: string | null }
  | { ok: false; error: "empty" };

export async function generateSectionAction(
  input: unknown,
): Promise<GenerateActionResult> {
  const { section } = sectionSchema.parse(input);
  const user = await requireUser();
  const result = await generateSection(user.id, section);
  refresh();
  if (result.ok) return { ok: true };
  return result.error === "cooldown"
    ? {
        ok: false,
        error: "cooldown",
        nextAvailableAt: result.nextAvailableAt?.toISOString() ?? null,
      }
    : result;
}

/** First visit: all four sections. `false`: every section came back empty, so the page would not change. */
export async function generateAllAction(): Promise<boolean> {
  const user = await requireUser();
  const results = await generateAll(user.id);
  refresh();
  return results.some((r) => r.ok);
}

const mediaSchema = z.strictObject({ mediaId: z.int().positive() });

/** No refresh(): the card turns into its Undo tile on the client; a reload simply omits it. */
export async function notInterestedAction(input: unknown): Promise<void> {
  const { mediaId } = mediaSchema.parse(input);
  const user = await requireUser();
  await markNotInterested(user.id, mediaId);
}

export async function undoNotInterestedAction(input: unknown): Promise<void> {
  const { mediaId } = mediaSchema.parse(input);
  const user = await requireUser();
  await undoNotInterested(user.id, mediaId);
}
