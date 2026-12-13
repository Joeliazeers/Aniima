import { config } from "@/config";
import { checkHealth } from "@/server/health/service";

// Public on purpose: the uptime monitor calls it without a session. Returns no details.
// CORS only for the desktop shell's bootstrap page, so it can read the status: a Funnel 502 carries no
// CORS header (the fetch fails, the shell shows retry) and a 503 from here is read as down.
// "degraded" (worker behind, pages still render) stays a 503 for the monitor; the shell still opens on it.
export async function GET(request: Request) {
  const { ok, serving } = await checkHealth();
  const origin = request.headers.get("origin");
  const headers = new Headers({ Vary: "Origin" });
  if (origin && config.desktop.shellOrigins.some((o) => o === origin))
    headers.set("Access-Control-Allow-Origin", origin);
  return Response.json(
    { status: ok ? "ok" : serving ? "degraded" : "unavailable" },
    { status: ok ? 200 : 503, headers },
  );
}
