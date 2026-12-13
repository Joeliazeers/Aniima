import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

// Same server and credentials as the dev DATABASE_URL in .env, but the
// animangalist_test database (created by docker/dev-init.sql).
const { DATABASE_URL } = loadEnv("test", import.meta.dirname, "");
const testDatabaseUrl = DATABASE_URL && new URL(DATABASE_URL);
if (testDatabaseUrl) testDatabaseUrl.pathname = "/animangalist_test";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    projects: [
      {
        extends: true,
        test: { name: "unit", include: ["tests/unit/**/*.test.ts"] },
      },
      {
        extends: true,
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          globalSetup: ["tests/integration/global-setup.ts"],
          // One shared database: files that truncate the catalog must not interleave.
          fileParallelism: false,
          env: testDatabaseUrl ? { DATABASE_URL: testDatabaseUrl.href } : {},
        },
      },
    ],
  },
});
