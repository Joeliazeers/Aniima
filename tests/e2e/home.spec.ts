import { expect, test } from "@playwright/test";
import { freshClientIp } from "./client-ip";

// Phase 6b (DESIGN.md "Home"): /home is the signed-in landing, and "+1" works from Continue watching.
// 5142 is Cowboy Bebop: Tengoku no Tobira, a one-episode movie (dev catalog, pnpm db:pull-catalog).

const TITLE = "Cowboy Bebop: Tengoku no Tobira";

test.use({
  extraHTTPHeaders: {
    "x-forwarded-for": freshClientIp(),
  },
});

test("sign-up lands on /home, `/` follows, and Continue watching has +1", async ({
  page,
}) => {
  await page.goto("/register");
  await page.getByLabel("Username").fill(`e2e_${Date.now().toString(36)}`);
  await page.getByLabel("Password", { exact: true }).fill("lantern-violet-42");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL("/home");
  await expect(
    page.getByRole("heading", { name: "Nothing on the go" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Open Discover" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: /^This season · / }),
  ).toBeVisible();

  await page.goto("/");
  await expect(page).toHaveURL("/home");

  await page.goto("/anime/5142");
  const status = page.getByRole("button", { name: /change list status/ });
  const watching = page.getByRole("menuitemradio", { name: "Watching" });
  // The first click can land before hydration on a busy dev server; open until the menu shows.
  await expect(async () => {
    await status.click();
    await expect(watching).toBeVisible({ timeout: 1000 });
  }).toPass();
  await watching.click();
  // The toast comes once the server has saved it; the button name changes optimistically before that.
  await expect(
    page.getByRole("status").filter({ hasText: "added to Watching" }),
  ).toBeVisible();

  await page.goto("/home");
  const row = page.getByRole("region", { name: "Continue watching" });
  await row
    .getByRole("button", { name: `Mark episode 1 of ${TITLE} done` })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "marked Completed" }),
  ).toBeVisible();
});
