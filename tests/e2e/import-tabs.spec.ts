import { expect, test } from "@playwright/test";
import { freshClientIp } from "./client-ip";

test.use({ extraHTTPHeaders: { "x-forwarded-for": freshClientIp() } });

test("settings: the import sheet picks MyAnimeList or AniList; the old connections URL lands there", async ({
  page,
}) => {
  await page.goto("/register");
  await page.getByLabel("Username").fill(`e2e_${Date.now().toString(36)}`);
  await page.getByLabel("Password", { exact: true }).fill("lantern-violet-42");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL("/home");

  await page.goto("/settings/connections");
  await expect(page).toHaveURL(/\/settings#myanimelist$/);

  // Every setting explains itself behind its (i).
  await page.getByRole("button", { name: "About Import a list" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "AniList" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");

  const open = page.getByRole("button", { name: "Import…" });
  const sheet = page.getByRole("dialog", { name: "Import a list" });
  // The first click can land before hydration on a busy dev server; open until the sheet shows.
  await expect(async () => {
    await open.click();
    await expect(sheet).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(
    sheet.getByRole("region", { name: "Import from MyAnimeList" }),
  ).toBeVisible();
  await sheet.getByRole("tab", { name: "AniList" }).click();
  await expect(
    sheet.getByRole("region", { name: "Import from AniList" }),
  ).toBeVisible();
  await expect(
    sheet.getByRole("region", { name: "Import from MyAnimeList" }),
  ).toHaveCount(0);
  await expect(sheet.getByLabel("AniList username")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
});
