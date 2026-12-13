import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";
import { sessionUser } from "@/server/auth/guards";

// No route lives here: rewriting to it renders app/not-found.tsx with a real 404.
const NOT_FOUND_PATH = "/_admin-not-found";

/**
 * `/` is the guests' landing; a signed-in visitor goes to /home (docs/plan/04 §4.5), from the session
 * cookie's presence: /home's requireUser() is the guard, so a stale cookie ends on /login.
 * `/admin`: under `next start` (cacheComponents) every page streams a prerendered shell first, so the
 * pages' redirect / notFound() land after a 200. Answering here gives a guest a real 307 and a non-admin
 * a real 404. Status codes only: every admin page and action still calls requireAdmin() (docs/plan/01, rule 5).
 */
export async function proxy(request: NextRequest) {
  const hasCookie = getSessionCookie(request) !== null;
  if (request.nextUrl.pathname === "/")
    return hasCookie
      ? NextResponse.redirect(new URL("/home", request.url))
      : NextResponse.next();
  const user = hasCookie ? await sessionUser(request.headers) : null;
  if (!user) return NextResponse.redirect(new URL("/login", request.url));
  return user.role === "admin"
    ? NextResponse.next()
    : NextResponse.rewrite(new URL(NOT_FOUND_PATH, request.url));
}

export const config = { matcher: ["/", "/admin/:path*"] };
