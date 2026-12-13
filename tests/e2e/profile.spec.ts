import { expect, test } from "@playwright/test";
import { freshClientIp } from "./client-ip";

// Phase 5: a private profile is a 404 to everyone else, public again on toggle. Dev server + dev DB.

test.use({
  extraHTTPHeaders: {
    "x-forwarded-for": freshClientIp(),
  },
});

test("privacy switch hides the profile from guests and brings it back", async ({
  page,
  browser,
}) => {
  const username = `e2e_${Date.now().toString(36)}`;
  await page.goto("/register");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill("lantern-violet-42");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL("/home");

  const guest = await browser.newContext();
  const guestPage = await guest.newPage();
  await guestPage.goto(`/u/${username}`);
  await expect(
    guestPage.getByRole("heading", { level: 1, name: username }),
  ).toBeVisible();

  await page.goto("/settings");
  const toggle = page.getByRole("switch", { name: "Public profile" });
  await expect(async () => {
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false", {
      timeout: 1000,
    });
  }).toPass();

  await expect(async () => {
    await guestPage.goto(`/u/${username}`);
    await expect(
      guestPage.getByRole("heading", { name: "Page not found" }),
    ).toBeVisible({
      timeout: 1500,
    });
  }).toPass();
  await page.goto(`/u/${username}`);
  await expect(page.getByText("Only you can see this page")).toBeVisible();

  await page.goto("/settings");
  await page.getByRole("switch", { name: "Public profile" }).click();
  await expect(async () => {
    await guestPage.goto(`/u/${username}`);
    await expect(
      guestPage.getByRole("heading", { level: 1, name: username }),
    ).toBeVisible({ timeout: 1500 });
  }).toPass();
  await guest.close();
});
