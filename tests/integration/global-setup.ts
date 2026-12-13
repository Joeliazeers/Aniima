import type { TestProject } from "vitest/node";
import { runMigrations } from "@/server/db/migrate";

// Real Postgres from compose.dev.yaml; schema comes only from the committed migrations.
export default async function setup(project: TestProject) {
  const url = project.config.env.DATABASE_URL;
  if (!url)
    throw new Error(
      "integration project needs env.DATABASE_URL (vitest.config.ts)",
    );
  await runMigrations(url);
}
