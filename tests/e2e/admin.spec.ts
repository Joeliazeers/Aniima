import { expect, type Page, test } from "@playwright/test";
import postgres from "postgres";
import { adminSeedEnv, env } from "@/lib/env";
import { freshClientIp } from "./client-ip";

// Admin panel (DESIGN.md "Admin"). Runs against the dev server and dev DB; prerequisite: `pnpm seed:dev`.

test.use({
  extraHTTPHeaders: {
    "x-forwarded-for": freshClientIp(),
  },
});

async function logInAsAdmin(page: Page) {
  const { ADMIN_USERNAME, ADMIN_PASSWORD } = adminSeedEnv();
  await page.goto("/login");
  await page.getByLabel("Username").fill(ADMIN_USERNAME);
  await page.getByLabel("Password", { exact: true }).fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL("/home");
}

const adminNav = (page: Page) =>
  page.getByRole("navigation", { name: "Admin" });

test("the dashboard shows the catalog, queues, imports and failed jobs; the audit log filters", async ({
  page,
}) => {
  await logInAsAdmin(page);
  await page.goto("/admin");
  for (const name of ["Catalog", "Queues", "Recent imports", "Failed jobs"])
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  await expect(
    adminNav(page).getByRole("link", { name: "Dashboard" }),
  ).toHaveAttribute("aria-current", "page");

  await adminNav(page).getByRole("link", { name: "Audit log" }).click();
  await expect(page).toHaveURL("/admin/audit");
  await page
    .getByRole("navigation", { name: "Filter by type" })
    .getByRole("link", { name: "Jobs" })
    .click();
  await expect(page).toHaveURL("/admin/audit?entity=job");
  await expect(
    page
      .getByRole("navigation", { name: "Filter by type" })
      .getByRole("link", { name: "Jobs" }),
  ).toHaveAttribute("aria-current", "page");
});

// The full fetch needs the worker and a live provider (covered by tests/integration/quick-add.test.ts);
// a title the catalog has is answered without either. AniList 1 is Cowboy Bebop, #5140 in the dev catalog.
test("quick add answers a known title at once and refuses an unreadable link", async ({
  page,
}) => {
  await logInAsAdmin(page);
  await page.goto("/admin/quick-add");
  const field = page.getByLabel("MAL or AniList URL or ID");
  await field.fill("https://myanimelist.net/manga/2/Berserk");
  await expect(page.getByRole("radio", { name: "MAL" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(page.getByRole("radio", { name: "Manga" })).toHaveAttribute(
    "aria-checked",
    "true",
  );

  await field.fill("https://anilist.co/anime/1/Cowboy-Bebop/");
  await page.getByRole("button", { name: "Fetch" }).click();
  await expect(
    page.getByText("#5140 Cowboy Bebop is already in the catalog."),
  ).toBeVisible();
  await page.getByRole("link", { name: "Open it" }).click();
  await expect(page).toHaveURL(/\/anime\/5140\//);

  await page.goto("/admin/quick-add");
  await field.fill("https://kitsu.io/anime/1");
  await page.getByRole("button", { name: "Fetch" }).click();
  await expect(field).toHaveAttribute("aria-invalid", "true");
});

test("media: create a hand-made title, keep edits on a field error, save, find it, delete it", async ({
  page,
}) => {
  const title = `E2E Manga ${Date.now().toString(36)}`;
  await logInAsAdmin(page);
  await page.goto("/admin/media/new");
  await page.getByRole("radio", { name: "Manga" }).click();
  await page.getByLabel("Romaji title").fill(title);
  await page.getByLabel("Chapters").fill("12");
  await page.getByRole("button", { name: "Create title" }).click();
  await expect(page).toHaveURL(/\/admin\/media\/\d+\?created=1$/);

  // Next 16 keeps the previous route (the create form) mounted but hidden: act on the visible one.
  const chapters = page.getByLabel("Chapters").filter({ visible: true });
  await chapters.fill("twelve");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(chapters).toHaveAttribute("aria-invalid", "true");
  await expect(chapters).toHaveValue("twelve");
  await chapters.fill("13");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Saved." }),
  ).toBeVisible();

  await page.goto(`/admin/media?q=${encodeURIComponent(title)}`);
  await page
    .getByRole("link", { name: new RegExp(title) })
    .first()
    .click();
  await page.getByRole("button", { name: "Delete title…" }).click();
  await page.getByRole("button", { name: "Delete title", exact: true }).click();
  await expect(page).toHaveURL("/admin/media?deleted=1");

  await page.goto("/admin/audit?entity=media");
  await expect(page.getByText(`@admin deleted media #`).first()).toBeVisible();
});

test("users: a reset password lets the user in; disabling signs them out", async ({
  page,
  browser,
}) => {
  const username = `e2e_${Date.now().toString(36)}`;
  const user = await browser.newPage({
    extraHTTPHeaders: {
      "x-forwarded-for": freshClientIp(),
    },
  });
  await user.goto("/register");
  await user.getByLabel("Username").fill(username);
  await user.getByLabel("Password", { exact: true }).fill("lantern-violet-42");
  await user.getByRole("button", { name: "Create account" }).click();
  await expect(user).toHaveURL("/home");

  await logInAsAdmin(page);
  await page.goto(`/admin/users?q=${username}`);
  const more = page
    .getByRole("button", { name: `More actions for @${username}` })
    .first();
  await more.click();
  await page.getByRole("menuitem", { name: "Reset password…" }).click();
  await page.getByRole("button", { name: "Reset password" }).click();
  const temp = await page
    .getByLabel("Temporary password", { exact: true })
    .inputValue();
  expect(temp.length).toBeGreaterThanOrEqual(10);
  await page.getByRole("button", { name: "Done" }).click();
  await expect(
    page.getByLabel("Temporary password", { exact: true }),
  ).toBeHidden();

  // The reset ended the user's session; the temporary password signs them in.
  await user.goto("/home");
  await expect(user).toHaveURL("/login");
  // A click before hydration posts the bare form and reloads /login empty; fill and log in until it lands.
  await expect(async () => {
    await user.getByLabel("Username").fill(username);
    await user.getByLabel("Password", { exact: true }).fill(temp);
    await user.getByRole("button", { name: "Log in" }).click();
    await expect(user).toHaveURL("/home", { timeout: 5000 });
  }).toPass();

  await more.click();
  await page.getByRole("menuitem", { name: "Disable account…" }).click();
  await page.getByRole("button", { name: "Disable account" }).click();
  await expect(
    page.getByText("Disabled", { exact: true }).first(),
  ).toBeVisible();
  await user.goto("/home");
  await expect(user).toHaveURL("/login");
  await user.close();
});

test("a signed-in non-admin gets a 404 on every admin page", async ({
  page,
}) => {
  await page.goto("/register");
  await page.getByLabel("Username").fill(`e2e_${Date.now().toString(36)}`);
  await page.getByLabel("Password", { exact: true }).fill("lantern-violet-42");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL("/home");
  for (const path of [
    "/admin",
    "/admin/audit",
    "/admin/quick-add",
    "/admin/media",
    "/admin/media/new",
    "/admin/media/5140",
    "/admin/users",
    "/admin/bulk",
    "/admin/jobs",
    "/admin/duplicates",
    "/admin/custom",
  ]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
    await expect(adminNav(page)).toHaveCount(0);
  }
});

// No worker runs in e2e: a job left `created` makes /api/health 503 after 15 min, so cancel what Run queued.
test.afterAll(async () => {
  const sql = postgres(env().DATABASE_URL, { max: 1 });
  await sql`UPDATE pgboss.job SET state = 'cancelled', completed_on = now()
    WHERE name = 'recompute_bayes' AND state = 'created'`;
  await sql.end();
});

test("bulk import previews, refuses a bad file whole, imports a good one; jobs and duplicates open", async ({
  page,
}) => {
  const title = `E2E Bulk ${Date.now().toString(36)}`;
  await logInAsAdmin(page);
  await page.goto("/admin/bulk");
  const data = page.getByLabel("Paste JSON or CSV");

  await data.fill(`kind,titleRomaji\nanime,${title}\nanime,`);
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.getByText("Row 2: titleRomaji")).toBeVisible();
  await page.getByRole("button", { name: "Import all rows" }).click();
  await expect(page.getByText("Added")).toHaveCount(0);

  await data.fill(`kind,titleRomaji\nanime,${title}`);
  await page.getByRole("button", { name: "Import all rows" }).click();
  await expect(page.getByText("Added 1 titles to the catalog.")).toBeVisible();

  await page.goto(`/admin/media?q=${encodeURIComponent(title)}`);
  await page.getByRole("link", { name: title }).first().click();
  await page.getByRole("button", { name: "Delete title…" }).click();
  await page.getByRole("button", { name: "Delete title", exact: true }).click();
  await expect(page).toHaveURL("/admin/media?deleted=1");

  await page.goto("/admin/jobs");
  await page.getByRole("button", { name: "Run" }).last().click();
  // Without a worker, a job queued by an earlier run is still waiting: the dedupe message is a pass too.
  await expect(
    page.getByText(/^(Queued\.|Already queued or running\.)/),
  ).toBeVisible();
  await page.goto("/admin/duplicates");
  await expect(page.getByRole("heading", { name: "Duplicates" })).toBeVisible();
  await page.goto("/admin/custom");
  await expect(
    page.getByRole("heading", { name: "Custom entries" }),
  ).toBeVisible();
});
