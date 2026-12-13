import { expect, type Page, test } from "@playwright/test";
import { adminSeedEnv } from "@/lib/env";
import { freshClientIp } from "./client-ip";

// Runs against the dev server and dev DB. Prerequisite: `pnpm seed:dev` (creates the .env admin).

const PASSWORD = "lantern-violet-42";

// Better Auth limits sign-ups to 3 an hour per IP; a fresh client IP per run keeps re-runs from hitting it
// (dev reads X-Forwarded-For first).
test.use({
  extraHTTPHeaders: {
    "x-forwarded-for": freshClientIp(),
  },
});

const banner = (page: Page) => page.getByRole("banner");
const accountMenu = (page: Page, username: string) =>
  banner(page).getByRole("button", { name: `Account menu for @${username}` });

async function logIn(page: Page, username: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

test("register, log out, log back in", async ({ page }) => {
  const username = `e2e_${Date.now().toString(36)}`;

  await page.goto("/register");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL("/home");
  await expect(accountMenu(page, username)).toBeVisible();

  await accountMenu(page, username).click();
  await page.getByRole("menuitem", { name: "Log out" }).click();
  await expect(
    banner(page).getByRole("link", { name: "Log in" }),
  ).toBeVisible();

  await logIn(page, username.toUpperCase(), PASSWORD);
  await expect(page).toHaveURL("/home");
  await expect(accountMenu(page, username)).toBeVisible();
});

test("a wrong password says so and stays on the form", async ({ page }) => {
  await logIn(page, "nobody_here", "wrong-password-1");
  await expect(
    page.getByRole("alert").filter({ hasText: "Invalid username or password" }),
  ).toBeVisible();
  await expect(page).toHaveURL("/login");
});

test("a reserved username is refused under its field", async ({ page }) => {
  await page.goto("/register");
  await page.getByLabel("Username").fill("admin");
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  const field = page.getByLabel("Username");
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toBeFocused();
  await expect(page.getByText("That username is reserved.")).toBeVisible();
});

test("the admin logs in through the normal form and reaches /admin", async ({
  page,
}) => {
  const { ADMIN_USERNAME, ADMIN_PASSWORD } = adminSeedEnv();
  await logIn(page, ADMIN_USERNAME, ADMIN_PASSWORD);
  await accountMenu(page, ADMIN_USERNAME.toLowerCase()).click();
  await page.getByRole("menuitem", { name: "Admin" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Admin" }),
  ).toBeVisible();
});

test("/admin sends a guest to the login page", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL("/login");
});
