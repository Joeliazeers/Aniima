import { expect, test } from "@playwright/test";

// Runs against the dev catalog (pnpm db:pull-catalog), like the dev server it starts.

test("filters write the URL and keyset pages never use OFFSET", async ({
  page,
}) => {
  await page.goto("/browse");
  await expect(page.getByRole("heading", { name: "Results" })).toBeAttached();

  await page.getByRole("button", { name: "Action", exact: true }).click();
  await expect(page).toHaveURL(/genre=action/);

  const next = page.getByRole("link", { name: "Next page" });
  await expect(next).toHaveAttribute("href", /after=/);
  await next.click();
  await expect(page).toHaveURL(/after=/);
  await expect(page.getByRole("link", { name: "First page" })).toBeVisible();

  // Changing a filter drops the cursor.
  await page.getByRole("tab", { name: "Manga" }).click();
  await expect(page).toHaveURL(/kind=manga/);
  await expect(page).not.toHaveURL(/after=/);
});

test("search finds a title and tolerates a typo", async ({ page }) => {
  await page.goto("/browse");
  await page
    .getByRole("searchbox", { name: "Search titles" })
    .fill("attack on titn");
  await expect(page).toHaveURL(/q=attack\+on\+titn/);
  await expect(page.getByText("Showing close matches")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: /Shingeki no Kyojin/ }).first(),
  ).toBeVisible();
});

test("an invalid URL is cleaned, not rejected", async ({ page }) => {
  const res = await page.goto(
    "/browse?kind=book&sort=nope&year=abc&after=garbage",
  );
  expect(res?.status()).toBe(200);
  await expect(
    page.getByRole("tab", { name: "Anime", selected: true }),
  ).toBeVisible();
});
