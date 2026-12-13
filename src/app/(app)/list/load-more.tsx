"use server";

import type { ReactNode } from "react";
import { z } from "zod";
import { ListEntries } from "@/components/list/list-entries";
import { requireUser } from "@/server/auth/guards";
import { parseListParams } from "@/server/list/list-params";
import { listPage } from "@/server/list/service";

// "Load more" on /list (04 §4.3): the next keyset page, rendered on the server and appended by the client.

const inputSchema = z.object({
  params: z.record(z.string(), z.string()),
  view: z.enum(["table", "grid", "list"]),
});

export async function loadMoreList(
  input: unknown,
): Promise<{ rows: ReactNode; nextCursor: string | null }> {
  const parsed = inputSchema.parse(input);
  // The same canonicalisation as the page: unknown values fall back, a bad cursor is dropped.
  const { query, after } = parseListParams(parsed.params);
  if (!after) throw new Error("loadMoreList needs a valid cursor");
  const user = await requireUser();
  const page = await listPage(user.id, query, after);
  return {
    rows: (
      <ListEntries
        rows={page.rows}
        view={parsed.view}
        showStatus={query.status === "all"}
      />
    ),
    nextCursor: page.nextCursor,
  };
}
