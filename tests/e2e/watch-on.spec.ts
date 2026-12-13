import { expect, test } from "@playwright/test";
import { freshClientIp } from "./client-ip";

// Dev catalog: 27568 is Sousou no Frieren, which lists Netflix, Crunchyroll, Bilibili TV, Hulu, YouTube...
test.use({
  locale: "id-ID",
  extraHTTPHeaders: { "x-forwarded-for": freshClientIp() },
});

test("Watch on follows the region: the browser's language until the user picks one", async ({
  page,
}) => {
  const watch = (name: string) =>
    page.getByRole("link", { name: new RegExp(`^Watch on ${name}`) });

  // A guest in Indonesia (id-ID): Southeast Asian services, and the Muse / Ani-One searches.
  await page.goto("/anime/27568");
  await expect(watch("Bilibili TV")).toBeVisible();
  await expect(watch("Netflix")).toBeVisible();
  await expect(watch("Hulu")).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: /^Search Muse Asia/ }),
  ).toBeVisible();

  await page.goto("/register");
  await page.getByLabel("Username").fill(`e2e_${Date.now().toString(36)}`);
  await page.getByLabel("Password", { exact: true }).fill("lantern-violet-42");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL("/home");

  await page.goto("/settings");
  await page
    .getByLabel("Where you watch from", { exact: true })
    .selectOption({ label: "United States" });
  await expect(
    page.getByLabel("Where you watch from", { exact: true }),
  ).toBeEnabled();

  await page.goto("/anime/27568");
  await expect(watch("Hulu")).toBeVisible();
  await expect(watch("Bilibili TV")).toHaveCount(0);
  await expect(page.getByRole("link", { name: /^Search Muse/ })).toHaveCount(0);
});
