import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { auth, type SessionUser } from "./auth";

/**
 * The signed-in, enabled user, or null. Read once per request (React `cache`), so the header and the
 * page share one session lookup. Reads the request: call it inside a Suspense boundary (cacheComponents).
 */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> =>
  // headers() first: it ends a prerender here, before auth() parses runtime env (`next build` has none).
  sessionUser(await headers()),
);

/** The enabled user behind these request headers, or null. Also read by proxy.ts, which has no headers(). */
export async function sessionUser(
  requestHeaders: Headers,
): Promise<SessionUser | null> {
  const result = await auth().api.getSession({ headers: requestHeaders });
  if (!result || result.user.disabledAt) return null;
  return result.user;
}

/**
 * Every action, handler and private page calls this itself (docs/plan/01, rule 5); proxy.ts is not a guard.
 */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** Non-admins get a 404, not a 403: the admin area doesn't announce itself. */
export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "admin") notFound();
  return user;
}
