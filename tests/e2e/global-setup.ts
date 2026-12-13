import {
  type BrowserContext,
  chromium,
  type FullConfig,
} from "@playwright/test";
import { adminSeedEnv } from "@/lib/env";
import { freshClientIp } from "./client-ip";

// `next dev` compiles a route, server and client chunks, on its first browser load. With every worker
// hitting cold routes at once, the first test of each worker timed out. Load them once, one by one, in a
// real browser before the workers start; against `next start` this takes a few seconds.
const GUEST_ROUTES = [
  "/",
  "/login",
  "/register",
  "/browse",
  "/anime/5142",
  "/manga/26304",
  "/u/demo_watcher",
  "/dev/selection",
];
// A guest is redirected before these render, so they load with the admin's session (also a user).
const SIGNED_IN_ROUTES = [
  "/home",
  "/list",
  "/list/custom",
  "/discover",
  "/settings",
  "/admin",
  "/admin/audit",
  "/admin/quick-add",
  "/admin/media",
  "/admin/media/new",
  "/admin/media/5140",
  "/admin/users",
];
const PAGE_TIMEOUT_MS = 120_000;

async function warm(context: BrowserContext, paths: string[]) {
  const page = await context.newPage();
  for (const path of paths) await page.goto(path, { timeout: PAGE_TIMEOUT_MS });
  await page.close();
}

export default async function globalSetup(config: FullConfig) {
  const baseURL = config.projects[0]?.use.baseURL;
  if (!baseURL) throw new Error("warm-up: no baseURL in playwright.config");
  const browser = await chromium.launch();
  // Its own client IP: sign-ins are rate-limited per IP, and some specs sign in without one.
  const context = await browser.newContext({
    baseURL,
    extraHTTPHeaders: { "x-forwarded-for": freshClientIp() },
  });
  await warm(context, GUEST_ROUTES);
  await context.request.get("/api/search?q=bebop");

  const { ADMIN_USERNAME, ADMIN_PASSWORD } = adminSeedEnv();
  // The context's request client shares its cookies, so the pages below are signed in.
  const signIn = await context.request.post("/api/auth/sign-in/username", {
    data: { username: ADMIN_USERNAME, password: ADMIN_PASSWORD },
    headers: { origin: baseURL },
  });
  if (!signIn.ok())
    throw new Error(
      `warm-up: admin sign-in failed (${String(signIn.status())})`,
    );
  await warm(context, SIGNED_IN_ROUTES);
  await browser.close();
}
