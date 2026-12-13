import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { runMigrations } from "@/server/db/migrate";

// Dev: `pnpm db:migrate`. Prod: the one-shot `migrate` service (dist/scripts/migrate.js).
await runMigrations(env().DATABASE_URL);
logger.info("migrations applied");
