import { expect, test } from "@playwright/test";

test("landing renders its headline and the trending strip", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Every episode. Every chapter. One list.",
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Trending this season" }),
  ).toBeVisible();
});

test("health endpoint reports ok", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ status: "ok" });
});
