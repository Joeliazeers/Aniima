import { timingSafeEqual } from "node:crypto";
import { z } from "zod";

// The link cookie (docs/plan/03, Linking step 2): state + PKCE verifier between /settings and the callback.

export const MAL_LINK_COOKIE = "mal_link";

const cookieSchema = z.object({
  state: z.string().min(1),
  verifier: z.string().min(1),
});

/** The verifier when the cookie holds the state MAL sent back; null for a missing, forged or stale one. */
export function verifierFor(cookie: string | undefined, state: string) {
  let parsed: z.infer<typeof cookieSchema>;
  try {
    parsed = cookieSchema.parse(JSON.parse(cookie ?? ""));
  } catch {
    return null; // no cookie, or not ours
  }
  const a = Buffer.from(parsed.state);
  const b = Buffer.from(state);
  return a.length === b.length && timingSafeEqual(a, b)
    ? parsed.verifier
    : null;
}
