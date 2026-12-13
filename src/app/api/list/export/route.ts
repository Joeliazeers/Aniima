import { z } from "zod";
import { requireUser } from "@/server/auth/guards";
import { exportRows, toJson, toMalXml } from "@/server/list/export";

const query = z.object({ format: z.enum(["json", "mal"]) });

const FILES = {
  json: { type: "application/json", name: "aniima-list.json", body: toJson },
  mal: { type: "application/xml", name: "aniima-list-mal.xml", body: toMalXml },
} as const;

/** The signed-in user's own list as a download. Never cached: it is user data. */
export async function GET(request: Request) {
  const parsed = query.safeParse({
    format: new URL(request.url).searchParams.get("format"),
  });
  if (!parsed.success)
    return Response.json({ error: "invalid_format" }, { status: 400 });
  const user = await requireUser();
  const file = FILES[parsed.data.format];
  const rows = await exportRows(user.id);
  return new Response(file.body(rows), {
    headers: {
      "Content-Type": `${file.type}; charset=utf-8`,
      "Content-Disposition": `attachment; filename="${file.name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
