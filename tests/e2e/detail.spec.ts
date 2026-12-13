import { expect, test } from "@playwright/test";

// Runs against the dev catalog (pnpm db:pull-catalog): 26304 is Shingeki no Kyojin.

test("a stale slug is corrected, relations are grouped, genres link to browse", async ({
  page,
}) => {
  await page.goto("/anime/26304/old-title");
  await expect(page).toHaveURL(/\/anime\/26304\/shingeki-no-kyojin$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Shingeki no Kyojin" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Sequel" })).toBeVisible();
  await page.getByRole("link", { name: "Action", exact: true }).click();
  await expect(page).toHaveURL(/\/browse\?genre=action/);
});

test("the wrong kind is not found", async ({ page }) => {
  await page.goto("/manga/26304");
  await expect(
    page.getByRole("heading", { name: "Page not found" }),
  ).toBeVisible();
});

test("a playing PV stops when the page is left or the browser tab is hidden before the player is ready", async ({
  page,
}) => {
  // YouTube is not the system under test: the iframe never answers, so the player is never "ready".
  await page.route("https://www.youtube-nocookie.com/**", (route) =>
    route.fulfill({ body: "" }),
  );
  await page.goto("/anime/26304");
  const player = page.locator('iframe[src*="youtube-nocookie.com/embed/"]');
  const play = page.getByRole("button", { name: /^Play / });

  // A click before hydration does nothing; click until the player loads.
  await expect(async () => {
    await play.click();
    await expect(player).toHaveCount(1, { timeout: 2000 });
  }).toPass();
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(player).toHaveCount(0);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => false,
    });
  });

  // cacheComponents keeps the left page in the DOM (hidden): the iframe must be gone from it too.
  await play.click();
  await expect(player).toHaveCount(1);
  await page.getByRole("link", { name: "Action", exact: true }).click();
  await expect(page).toHaveURL(/\/browse\?genre=action/);
  await expect(player).toHaveCount(0);
});
