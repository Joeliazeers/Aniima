"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth/guards";
import { updatePrivacy, type PrivacyResult } from "@/server/profile/service";
import { updateRegion } from "@/server/profile/region";

// Settings > Privacy (docs/plan/04 §4.4): Zod -> requireUser() -> one service call.

const patchSchema = z.strictObject({
  profilePublic: z.boolean().optional(),
  showAge: z.boolean().optional(),
  birthdate: z.iso.date().nullable().optional(),
});

export async function updatePrivacyAction(
  input: unknown,
): Promise<PrivacyResult> {
  const patch = patchSchema.parse(input);
  const user = await requireUser();
  const result = await updatePrivacy(user.id, patch);
  refresh();
  return result;
}

// Settings > Region: where "Watch on" looks. "" = back to the browser's language.
const regionSchema = z.string().regex(/^([A-Z]{2})?$/);

export async function updateRegionAction(input: unknown) {
  const region = regionSchema.parse(input);
  const user = await requireUser();
  const result = await updateRegion(user.id, region || null);
  refresh();
  return result;
}
