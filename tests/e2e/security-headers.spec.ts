import { expect, test } from "@playwright/test";

// docs/plan/07 "Security checklist": the headers are on every response, and the CSP blocks nothing we ship.
test("every response carries the CSP and the security headers", async ({
  request,
}) => {
  for (const path of ["/", "/browse", "/api/health"]) {
    const headers = (await request.get(path)).headers();
    const csp = headers["content-security-policy"];
    expect(csp, path).toContain("default-src 'self'");
    expect(csp, path).toContain("frame-ancestors 'none'");
    expect(csp, path).toContain("object-src 'none'");
    expect(csp, path).toContain("img-src 'self' data: blob:");
    expect(headers["x-content-type-options"], path).toBe("nosniff");
    expect(headers["referrer-policy"], path).toBe(
      "strict-origin-when-cross-origin",
    );
    expect(headers["strict-transport-security"], path).toBe("max-age=31536000");
  }
});

test("the CSP lets covers, the theme script and hydration through", async ({
  page,
}) => {
  const violations: string[] = [];
  page.on("console", (msg) => {
    if (msg.text().includes("Content Security Policy"))
      violations.push(msg.text());
  });
  page.on("pageerror", (error) => violations.push(error.message));

  await page.goto("/browse");
  // next-themes' inline script set the theme before hydration.
  await expect(page.locator("html")).toHaveAttribute("data-theme", /.+/);
  const cover = page.locator("main li img").first();
  await expect(cover).toBeVisible();
  await expect
    .poll(() => cover.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  // Hydrated: the search palette (a client component) opens.
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();

  expect(violations).toEqual([]);
});
