import { headers } from "next/headers";
import { cache } from "react";
import { config } from "@/config";
import { getCurrentUser } from "@/server/auth/guards";
import { regionFromAcceptLanguage } from "@/server/catalog/streaming";
import * as repo from "./repo";

/**
 * Where the viewer is, for "Watch on": their saved region, else a guess from the browser's language, else
 * null. Reads the request: call it inside a Suspense boundary (cacheComponents). Never shared-cached.
 */
export const getViewerRegion = cache(async (): Promise<string | null> => {
  const user = await getCurrentUser();
  const saved = user ? await repo.findRegion(user.id) : null;
  return (
    saved ?? regionFromAcceptLanguage((await headers()).get("accept-language"))
  );
});

export const getSavedRegion = repo.findRegion;

/** A saved region is one the settings offer; "" or null clears it (back to the browser guess). */
export async function updateRegion(userId: string, region: string | null) {
  if (region !== null && !config.streaming.regionChoices.includes(region))
    return { ok: false as const };
  await repo.saveRegion(userId, region);
  return { ok: true as const };
}
