import { z } from "zod";
import { config } from "@/config";
import { getCurrentUser } from "@/server/auth/guards";
import { listStatesFor } from "@/server/list/service";
import { searchCatalog } from "@/server/catalog/browse-service";
import { logger } from "@/lib/logger";

const query = z.object({ q: z.string().max(config.search.maxQueryLength) });

// Public on purpose (a guest just gets no list info): the catalog is public (docs/plan/06). NSFW stays off until Phase 2's setting exists.
// No rate limit yet: an accepted low (docs/plan/07, "Security review 2026-10-16").
export async function GET(request: Request) {
  const parsed = query.safeParse({
    q: new URL(request.url).searchParams.get("q") ?? "",
  });
  if (!parsed.success)
    return Response.json({ error: "invalid_query" }, { status: 400 });
  try {
    const items = await searchCatalog(parsed.data.q, { includeNsfw: false });
    // Signed in: which hits are already on the list, so the palette offers "add" only for the rest.
    const user = await getCurrentUser();
    const states = await listStatesFor(
      user?.id,
      items.map((m) => m.id),
    );
    const listed = items
      .filter((m) => states.get(m.id)?.entry)
      .map((m) => m.id);
    return Response.json({ items, signedIn: user !== null, listed });
  } catch (err) {
    logger.error({ err }, "palette search failed");
    return Response.json({ error: "unavailable" }, { status: 503 });
  }
}
