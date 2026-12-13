import nextVitals from "eslint-config-next/core-web-vitals";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

// Layering (docs/plan/01): only repos touch the db; app/ goes through services.
// `import type` stays allowed so domain types derive from the pgEnums and tables.
const dbOnlyInRepos = {
  group: ["@/server/db/*", "**/db/*"],
  message:
    "Only server/<domain>/repo.ts imports the db client or Drizzle tables.",
  allowTypeImports: true,
};
const noReposInApp = {
  group: ["@/server/*/repo", "**/repo"],
  message: "app/ calls server/<domain>/service.ts, never a repo.",
};

export default defineConfig([
  ...nextVitals,
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-non-null-assertion": "warn",
      "no-empty": ["error", { allowEmptyCatch: false }],
      "no-restricted-properties": [
        "error",
        {
          object: "process",
          property: "env",
          message: "Read env through env() from @/lib/env.",
        },
      ],
    },
  },
  { files: ["src/lib/env.ts"], rules: { "no-restricted-properties": "off" } },
  {
    files: ["src/**/*.{ts,tsx}"],
    // The worker's entry points own the pool's lifecycle (size, close on shutdown), nothing else.
    ignores: [
      "src/server/**/repo.ts",
      "src/server/db/**",
      "src/worker/index.ts",
      "src/worker/cli.ts",
    ],
    rules: {
      "no-restricted-imports": ["error", { patterns: [dbOnlyInRepos] }],
    },
  },
  {
    // Later config replaces the rule's options, so app/ repeats the db pattern.
    files: ["src/app/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [dbOnlyInRepos, noReposInApp] },
      ],
    },
  },
  {
    files: ["**/*.{js,mjs,cjs}"],
    extends: [tseslint.configs.disableTypeChecked],
  },
  globalIgnores([
    ".next/**",
    "dist/**",
    "drizzle/**",
    "next-env.d.ts",
    "graphify-out/**",
    ".claude/**",
    ".agents/**",
    "playwright-report/**",
    "test-results/**",
    "desktop/**",
  ]),
]);
