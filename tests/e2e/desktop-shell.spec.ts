import { expect, test, type Page } from "@playwright/test";
import { freshClientIp } from "./client-ip";

// docs/plan/10 (D2): the desktop chrome, in a Chromium page that looks like the Tauri window. The stub
// records every window command instead of running it.

declare global {
  interface Window {
    __shellCalls: string[];
  }
}

test.use({ extraHTTPHeaders: { "x-forwarded-for": freshClientIp() } });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.__shellCalls = [];
    Object.assign(window, {
      __TAURI_INTERNALS__: {
        metadata: {
          currentWindow: { label: "main" },
          currentWebview: { label: "main", windowLabel: "main" },
        },
        invoke: (cmd: string) => {
          window.__shellCalls.push(cmd);
          return Promise.resolve(false);
        },
        transformCallback: () => 0,
      },
    });
  });
});

const calls = (page: Page) => page.evaluate(() => window.__shellCalls);

async function register(page: Page) {
  const username = `e2e_${Date.now().toString(36)}`;
  await page.goto("/register");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill("lantern-violet-42");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL("/home");
  return username;
}

test("a guest gets the title bar without the sidebar; the window controls call Tauri", async ({
  page,
}) => {
  await page.goto("/browse");
  await expect(page.locator("html")).toHaveAttribute("data-shell", "desktop");
  const bar = page.getByRole("banner");
  await expect(bar.getByRole("button", { name: "Back" })).toBeVisible();
  await expect(bar.getByRole("link", { name: "Log in" })).toBeVisible();
  await expect(
    page.getByRole("complementary", { name: "Sidebar" }),
  ).toHaveCount(0);
  // The web chrome is gone: one banner, the title bar (there is no site footer since 2026-12-01).
  await expect(page.getByRole("banner")).toHaveCount(1);
  await expect(page.locator("[data-site-header]")).toBeHidden();

  for (const name of ["Minimize", "Maximize", "Close"]) {
    await bar.getByRole("button", { name }).click();
  }
  await expect
    .poll(() => calls(page))
    .toEqual(
      expect.arrayContaining([
        "plugin:window|minimize",
        "plugin:window|toggle_maximize",
        "plugin:window|close",
      ]),
    );
});

test("signed in: sidebar, attribution, shortcuts, history and the collapsed rail", async ({
  page,
}) => {
  const username = await register(page);
  const sidebar = page.getByRole("complementary", { name: "Sidebar" });
  const nav = sidebar.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link")).toHaveText([
    "Home",
    "Browse",
    "My List",
    "Discover",
  ]);
  await expect(nav.getByRole("link", { name: "Home" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(
    sidebar.getByRole("button", { name: `Account menu for @${username}` }),
  ).toBeVisible();
  // PRODUCT.md: the attribution is required; in the shell it lives at the bottom of the sidebar.
  for (const source of ["AniList", "MyAnimeList", "AniDB", /ODbL/]) {
    await expect(sidebar.getByRole("link", { name: source })).toBeVisible();
  }

  const back = page.getByRole("button", { name: "Back" });
  await page.keyboard.press("Control+2");
  await expect(page).toHaveURL("/browse");
  await page.keyboard.press("Control+3");
  await expect(page).toHaveURL(/\/list/);
  await page.keyboard.press("Alt+ArrowLeft");
  await expect(page).toHaveURL("/browse");
  await page.getByRole("button", { name: "Forward" }).click();
  await expect(page).toHaveURL(/\/list/);
  await back.click();
  await expect(page).toHaveURL("/browse");
  await page.keyboard.press("Control+,");
  await expect(page).toHaveURL("/settings");

  // Ctrl+B: a 56px icon rail whose links keep their names, remembered across a reload.
  await page.keyboard.press("Control+b");
  await expect(sidebar).toHaveCSS("width", "56px");
  await expect(nav.getByRole("link", { name: "Browse" })).toBeVisible();
  await page.reload();
  await expect(sidebar).toHaveCSS("width", "56px");
  await sidebar.getByRole("button", { name: "Data sources" }).click();
  await expect(page.getByRole("menuitem", { name: "AniList" })).toBeVisible();
  await page.keyboard.press("Escape");
  await sidebar.getByRole("button", { name: "Expand sidebar" }).click();
  await expect(sidebar).toHaveCSS("width", "240px");
});

test("right-clicking a card opens its list menu at the pointer", async ({
  page,
}) => {
  await register(page);
  await page.goto("/browse");
  const card = page.locator('li[class*="group/card"]').first();
  // The grid streams in after the shell; boundingBox() doesn't wait for it.
  await card.waitFor();
  const box = await card.boundingBox();
  if (!box) throw new Error("no card on /browse (pnpm db:pull-catalog)");
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 3 };
  // The first right-click can land before hydration on a busy dev server.
  const open = page.getByRole("menuitem", { name: "Open" });
  await expect(async () => {
    await page.mouse.click(at.x, at.y, { button: "right" });
    await expect(open).toBeVisible({ timeout: 1000 });
  }).toPass();
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitemradio")).not.toHaveCount(0);
  await expect(menu.getByRole("menuitem", { name: "Copy link" })).toBeVisible();
  const menuBox = await menu.boundingBox();
  expect(Math.abs((menuBox?.x ?? 0) - at.x)).toBeLessThan(2);

  await open.click();
  await expect(page).toHaveURL(/\/(anime|manga)\/\d+/);
});

test("a plain browser keeps the web chrome", async ({ browser }) => {
  const page = await browser.newPage();
  await page.goto("/browse");
  await expect(page.locator("html")).not.toHaveAttribute("data-shell");
  await expect(page.locator("[data-site-header]")).toBeVisible();
  await expect(page.getByRole("button", { name: "Minimize" })).toHaveCount(0);
  await page.close();
});
