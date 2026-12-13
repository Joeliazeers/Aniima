import { adminSeedEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { closeDb } from "@/server/db/client";
import { ensureUser } from "@/server/auth/seed";

// Prod: runs in the one-shot `migrate` service after the migrations (docs/plan/08). Dev: part of `pnpm seed:dev`.
const { ADMIN_USERNAME, ADMIN_PASSWORD } = adminSeedEnv();
try {
  await ensureUser({
    username: ADMIN_USERNAME,
    password: ADMIN_PASSWORD,
    role: "admin",
  });
  logger.info({ username: ADMIN_USERNAME }, "admin seeded");
} finally {
  await closeDb();
}
