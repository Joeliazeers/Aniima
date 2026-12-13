import { expect, test } from "@playwright/test";
import { freshClientIp } from "./client-ip";

// Phase 6b (DESIGN.md, Navigation): phones get the bottom tab bar when signed in, one top row as a guest.

test.use({
  viewport: { width: 375, height: 740 },
  extraHTTPHeaders: {
    "x-forwarded-for": freshClientIp(),
  },
});

test("phones: a guest gets one top row, a signed-in user the tab bar", async ({
  page,
}) => {
  await page.goto("/browse");
  const banner = page.getByRole("banner");
  await expect(banner.getByRole("link", { name: "Browse" })).toBeVisible();
  await expect(banner.getByRole("link", { name: "Log in" })).toBeVisible();
  await expect(banner.getByRole("link", { name: "My List" })).toBeHidden();
  await expect(page.locator("[data-tab-bar]")).toHaveCount(0);

  const username = `e2e_${Date.now().toString(36)}`;
  await page.goto("/register");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill("lantern-violet-42");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(
    banner.getByRole("button", { name: `Account menu for @${username}` }),
  ).toBeVisible();

  await page.goto("/list");
  const tabs = page.getByRole("navigation", { name: "Main" });
  await expect(tabs.getByRole("link")).toHaveText([
    "Home",
    "Browse",
    "List",
    "Discover",
    "Profile",
  ]);
  await expect(tabs.getByRole("link", { name: "List" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  // The tab bar carries the nav: the top row keeps logo, search and avatar.
  await expect(banner.getByRole("link", { name: "Browse" })).toBeHidden();

  await tabs.getByRole("link", { name: "Discover" }).click();
  await expect(page).toHaveURL("/discover");
  await expect(tabs.getByRole("link", { name: "Discover" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await page.goto("/settings");
  await expect(tabs.getByRole("link", { name: "Profile" })).toHaveAttribute(
    "aria-current",
    "page",
  );
});
