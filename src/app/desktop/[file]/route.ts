import { readReleaseFile } from "@/server/desktop/service";

// Public on purpose: the shell's updater has no session. Serves latest.json, the installer and its signature.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ file: string }> },
) {
  const release = await readReleaseFile((await params).file);
  if (!release) return Response.json({ error: "not_found" }, { status: 404 });
  return new Response(new Uint8Array(release.body), {
    headers: {
      "Content-Type": release.type,
      // A new release must show up at once; the installer is immutable per version but is fetched rarely.
      "Cache-Control": "no-cache",
    },
  });
}
