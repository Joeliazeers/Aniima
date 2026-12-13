import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireUser } from "@/server/auth/guards";
import { MAL_LINK_COOKIE, verifierFor } from "@/server/mal/cookie";
import { completeLink } from "@/server/mal/link";

// MAL's redirect back (docs/plan/03, Linking step 4): verify state, then one service call.
// The one web route that calls a provider during a request (docs/plan/01).

const query = z.union([
  z.object({
    code: z.string().min(1).max(2048),
    state: z.string().min(1).max(256),
  }),
  z.object({ error: z.string().max(256) }),
]);

const back = (result: string) => `/settings?mal=${result}#myanimelist`;

export async function GET(request: NextRequest) {
  const parsed = query.safeParse(
    Object.fromEntries(request.nextUrl.searchParams),
  );
  const user = await requireUser();
  const jar = await cookies();
  const cookie = jar.get(MAL_LINK_COOKIE)?.value;
  jar.delete({ name: MAL_LINK_COOKIE, path: "/api/mal" });
  if (!parsed.success) redirect(back("failed"));
  if ("error" in parsed.data) redirect(back("denied"));
  const verifier = verifierFor(cookie, parsed.data.state);
  if (!verifier) redirect(back("expired"));
  const result = await completeLink(user.id, parsed.data.code, verifier);
  redirect(back(result.ok ? "linked" : "failed"));
}
