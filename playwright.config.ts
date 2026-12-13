import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// The admin e2e signs in with the .env admin (pnpm seed:dev creates it); Playwright doesn't read .env itself.
if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  testDir: "tests/e2e",
  // Compiles every route in a browser before the workers start (cold `next dev`).
  globalSetup: "./tests/e2e/global-setup.ts",
  // On the 8 GB WSL dev PC a cold `next dev` peaks near 5 GB; at 8 workers (half the cores) Chromium and
  // the workers pushed the box into swap and list.spec took 30-56 s. At 2 the long flows take ~7 s.
  workers: 2,
  // Under that memory pressure Turbopack snapshots its cache mid-run and every request stalls for 15-35 s:
  // both timeouts ride out one stall (measured 2026-10-16, docs/plan/07 "Testing strategy").
  timeout: 90_000,
  expect: { timeout: 40_000 },
  use: { baseURL: "http://localhost:3000" },
  webServer: {
    command: "pnpm dev",
    url: "http://localhost:3000/api/health",
    reuseExistingServer: true,
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      testIgnore: /desktop-shell\.spec\.ts/,
    },
    // docs/plan/10 Verification: the Tauri window, emulated (the spec stubs __TAURI_INTERNALS__) at the
    // shell's default size.
    {
      name: "desktop-shell",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1280, height: 800 },
      },
      testMatch: /desktop-shell\.spec\.ts/,
    },
  ],
});
