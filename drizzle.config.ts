import { defineConfig } from "drizzle-kit";

// generate only reads the schema; migrations run through scripts/migrate.ts.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/server/db/schema",
  out: "./drizzle",
});
