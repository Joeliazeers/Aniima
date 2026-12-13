import { expect, test } from "@playwright/test";

test.beforeEach(({ page }) => page.goto("/dev/selection"));

test("tabs: arrows move and activate, Home/End jump", async ({ page }) => {
  const anime = page.getByRole("tab", { name: "Anime" });
  const manga = page.getByRole("tab", { name: "Manga" });
  await anime.focus();
  await page.keyboard.press("ArrowRight");
  await expect(manga).toBeFocused();
  await expect(manga).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Home");
  await expect(anime).toHaveAttribute("aria-selected", "true");
});

test("segmented: arrows select; the selected segment carries a check", async ({
  page,
}) => {
  const table = page.getByRole("radio", { name: "Table" });
  await expect(table.locator("svg")).toHaveCount(1);
  await table.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Grid" })).toBeChecked();
  await expect(table.locator("svg")).toHaveCount(0);
});

test("chips: multi toggles with aria-pressed, single keeps exactly one", async ({
  page,
}) => {
  const comedy = page.getByRole("button", { name: /^Comedy/ });
  await comedy.click();
  await expect(comedy).toHaveAttribute("aria-pressed", "true");
  await comedy.click();
  await expect(comedy).toHaveAttribute("aria-pressed", "false");

  await page.getByRole("radio", { name: /^All/ }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: /^Watching/ })).toBeChecked();
  await expect(
    page
      .getByRole("radiogroup", { name: "List status" })
      .getByRole("radio", { checked: true }),
  ).toHaveCount(1);
});

test("checkbox: header is indeterminate for some rows", async ({ page }) => {
  const all = page.getByRole("checkbox", { name: "Select all" });
  // Set in an effect, so wait for hydration.
  await expect
    .poll(() => all.evaluate((el: HTMLInputElement) => el.indeterminate))
    .toBe(true);
  await all.check();
  await expect(page.getByRole("checkbox", { name: "Row 2" })).toBeChecked();
});

test("switch: toggles aria-checked and shows its state text", async ({
  page,
}) => {
  const sw = page.getByRole("switch", { name: "Show NSFW" });
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "true");
  await expect(sw).toContainText("On");
});

test("slider: keys step, value text, commit on key", async ({ page }) => {
  const slider = page.getByRole("slider", { name: "Minimum rating" });
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuetext", "7.5 and up");
  await page.keyboard.press("PageUp");
  await expect(slider).toHaveAttribute("aria-valuetext", "8.5 and up");
  await expect(page.getByTestId("committed")).toHaveText("Committed 8.5");
  await page.keyboard.press("End");
  await expect(slider).toHaveAttribute("aria-valuetext", "10 and up");
});

test("nav link: current page only on the matching item", async ({ page }) => {
  await expect(page.getByRole("link", { name: "Selection" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  // The header has its own Browse link: scope to the gallery's nav.
  await expect(
    page.getByRole("main").getByRole("link", { name: "Browse" }),
  ).not.toHaveAttribute("aria-current");
});
