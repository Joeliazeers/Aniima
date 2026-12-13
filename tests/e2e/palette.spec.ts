import { expect, test } from "@playwright/test";

// Runs against the dev catalog (pnpm db:pull-catalog).

test("the palette opens with Ctrl+K, tolerates typos and opens the picked title", async ({
  page,
}) => {
  await page.goto("/browse");
  const input = page.getByRole("combobox", { name: "Search anime and manga" });
  // The shortcut listener exists only after hydration: press until it answers.
  await expect(async () => {
    await page.keyboard.press("Control+k");
    await expect(input).toBeFocused({ timeout: 500 });
  }).toPass();
  await input.fill("attack on titn");
  await expect(
    page.getByRole("option", { name: /Shingeki no Kyojin/ }).first(),
  ).toBeVisible();
  await input.press("ArrowDown");
  await expect(page.getByRole("option", { selected: true })).toContainText(
    "Shingeki no Kyojin",
  );
  await input.press("Enter");
  await expect(page).toHaveURL(/\/(anime|manga)\/\d+\/.+/);
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("Enter without a selection opens /browse for the query and closes on Escape", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Search" }).click();
  const input = page.getByRole("combobox", { name: "Search anime and manga" });
  await input.fill("berserk");
  await expect(page.getByRole("option").first()).toBeVisible();
  await input.press("Enter");
  await expect(page).toHaveURL(/\/browse\?.*q=berserk/);

  await page.keyboard.press("Control+k");
  await expect(input).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(input).toBeHidden();
});
