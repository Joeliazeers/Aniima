import { expect, test } from "@playwright/test";
import { freshClientIp } from "./client-ip";

// Phase 6 (docs/plan/07 E2E): generate recs -> cooldown shown. Dev server + dev DB (seeded catalog).

test.use({
  extraHTTPHeaders: {
    "x-forwarded-for": freshClientIp(),
  },
});

test("first generate fills New for you and shows the cooldown, Not interested has Undo, an empty section keeps its button", async ({
  page,
}) => {
  const username = `e2e_${Date.now().toString(36)}`;
  await page.goto("/register");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill("lantern-violet-42");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL("/home");

  await page.goto("/discover");
  await page
    .getByRole("button", { name: "Generate my recommendations" })
    .click();

  const fresh = page.getByRole("region", { name: "New for you" });
  await expect(fresh.getByRole("listitem")).toHaveCount(10, {
    timeout: 20_000,
  });
  // Cold start (empty list): every pick still carries a reason.
  await expect(fresh.getByText("Highly rated:").first()).toBeVisible();
  await expect(
    fresh.getByRole("button", { name: /^Next picks at \d\d:\d\d$/ }),
  ).toHaveAttribute("aria-disabled", "true");

  // Not interested: a same-size tile with Undo; Undo brings the card back.
  const firstAdd = fresh
    .getByRole("button", { name: /^Add .+ to list$/ })
    .first();
  const label = await firstAdd.getAttribute("aria-label");
  const title = label!.replace(/^Add (.+) to list$/, "$1");
  await firstAdd.click();
  await page.getByRole("menuitem", { name: "Not interested" }).click();
  await expect(fresh.getByText("Hidden", { exact: true })).toBeVisible();
  const undo = fresh.getByRole("button", { name: `Undo: show ${title} again` });
  await expect(undo).toBeFocused();
  await undo.click();
  await expect(fresh.getByRole("button", { name: label! })).toBeFocused();

  // Nothing completed yet: Rewatch finds nothing and doesn't spend its cooldown.
  const rewatch = page.getByRole("region", { name: "Worth a rewatch" });
  await rewatch.getByRole("button", { name: "Generate picks" }).click();
  await expect(rewatch.getByText("None of your completed anime")).toBeVisible();
  await expect(
    rewatch.getByRole("button", { name: "Generate picks" }),
  ).toBeVisible();
});
