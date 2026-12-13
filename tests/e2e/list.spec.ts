import { expect, test } from "@playwright/test";
import { freshClientIp } from "./client-ip";

// Phase 3 acceptance (docs/plan/09): add → +1 → auto-complete → undo → score. Runs against the dev catalog
// (pnpm db:pull-catalog): 5142 is Cowboy Bebop: Tengoku no Tobira, a one-episode movie.

const TITLE = "Cowboy Bebop: Tengoku no Tobira";

// A fresh user per run, from a fresh client IP (Better Auth: 3 sign-ups an hour per IP).
test.use({
  extraHTTPHeaders: {
    "x-forwarded-for": freshClientIp(),
  },
});

test("add → +1 → auto-complete → undo, then remove → undo", async ({
  page,
}) => {
  await page.goto("/register");
  await page.getByLabel("Username").fill(`e2e_${Date.now().toString(36)}`);
  await page.getByLabel("Password", { exact: true }).fill("lantern-violet-42");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL("/home");

  await page.goto("/anime/5142");
  const toast = page.getByRole("status").filter({ hasText: TITLE });
  const status = page.getByRole("button", { name: /change list status/ });

  const watching = page.getByRole("menuitemradio", { name: "Watching" });
  // The first click can land before hydration on a busy dev server; open until the menu shows.
  await expect(async () => {
    await status.click();
    await expect(watching).toBeVisible({ timeout: 1000 });
  }).toPass();
  await watching.click();
  await expect(toast).toContainText("added to Watching");
  await expect(status).toHaveAccessibleName(/^Watching/);

  await page
    .getByRole("button", { name: `Mark episode 1 of ${TITLE} done` })
    .click();
  await expect(toast).toContainText("marked Completed");
  await expect(status).toHaveAccessibleName(/^Completed/);

  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect(status).toHaveAccessibleName(/^Watching/);
  await expect(
    page.getByRole("button", { name: /^Episode 0 of 1/ }),
  ).toBeVisible();

  // The score is set in place on the detail page, no editor.
  const score = page.getByLabel(`Your score for ${TITLE}`);
  await score.selectOption("8");
  await expect(toast).toContainText("saved");

  // Survives a reload: the undo and the score were saved, not just shown.
  await page.reload();
  await expect(status).toHaveAccessibleName(/^Watching/);
  await expect(score).toHaveValue("8");

  await status.click();
  await page.getByRole("menuitem", { name: "Remove from list" }).click();
  await expect(status).toHaveAccessibleName(/^Add to list/);
  // The undo history gets the change once the server has saved it, which the toast shows.
  await expect(toast).toContainText("removed from your list");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(status).toHaveAccessibleName(/^Watching/);

  // /list: the entry is under Watching, not under Completed.
  await page.goto("/list");
  await expect(page.getByRole("link", { name: TITLE })).toBeVisible();
  await page.getByRole("radio", { name: /^Completed/ }).click();
  await expect(page).toHaveURL(/status=completed/);
  await expect(page.getByText("Nothing under Completed")).toBeVisible();

  // A title the catalog lacks: the empty search offers a custom entry with the query prefilled.
  const custom = `Zz custom ${Date.now().toString(36)}`;
  await page.goto(`/browse?q=${encodeURIComponent(custom)}`);
  await page.getByRole("link", { name: "Add it as a custom title" }).click();
  await expect(page).toHaveURL(/\/list\/custom/);
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue(custom);
  await page.getByLabel(/Total episodes/).fill("3");
  await page.getByRole("button", { name: "Add to my list" }).click();
  await expect(page).toHaveURL(/\/list\?status=planning/);
  await expect(page.getByText(custom)).toBeVisible();
});

test("the title filter keeps what is typed while the URL catches up", async ({
  page,
}) => {
  await page.goto("/register");
  await page.getByLabel("Username").fill(`e2e_${Date.now().toString(36)}`);
  await page.getByLabel("Password", { exact: true }).fill("lantern-violet-42");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL("/home");

  await page.goto("/list");
  const filter = page.getByRole("searchbox", {
    name: "Filter your list by title",
  });
  // Slower than the debounce, so a URL update lands between keystrokes.
  await filter.pressSequentially("cowboy", { delay: 350 });
  await expect(filter).toHaveValue("cowboy");
  await expect(page).toHaveURL(/q=cowboy/);
  await expect(filter).toHaveValue("cowboy");

  await page.getByRole("link", { name: "Clear the filter" }).click();
  await expect(filter).toHaveValue("");
});
