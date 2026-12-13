import { adminSeedEnv, env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { closeDb } from "@/server/db/client";
import { ensureUser } from "@/server/auth/seed";
import { seedDemoList } from "@/server/list/service";

// Dev only (docs/plan/08, Dev workflow): the .env admin plus demo users anyone on the team can log in as.
const DEMO_PASSWORD = "demo-password-123";
// Lists are replaced on every run. demo_reader's 2,000 manga are the "2k-entry list renders fast" check
// (docs/plan/09, Phase 3); demo_newcomer stays empty for the empty states.
const DEMO_USERS = [
  {
    username: "demo_watcher",
    displayName: "Demo Watcher",
    list: { kind: "anime", count: 120 },
  },
  {
    username: "demo_reader",
    displayName: "Demo Reader",
    list: { kind: "manga", count: 2000 },
  },
  { username: "demo_newcomer", displayName: "Demo Newcomer", list: null },
] as const;

if (env().NODE_ENV === "production") {
  throw new Error("seed:dev refuses to run with NODE_ENV=production");
}

const { ADMIN_USERNAME, ADMIN_PASSWORD } = adminSeedEnv();
try {
  await ensureUser({
    username: ADMIN_USERNAME,
    password: ADMIN_PASSWORD,
    role: "admin",
  });
  for (const { list, ...demo } of DEMO_USERS) {
    const id = await ensureUser({
      ...demo,
      password: DEMO_PASSWORD,
      role: "user",
    });
    if (list) await seedDemoList(id, list.kind, list.count);
  }
  logger.info(
    { admin: ADMIN_USERNAME, demo: DEMO_USERS.map((u) => u.username) },
    "dev users seeded (demo password: docs/plan/08, Dev workflow)",
  );
} finally {
  await closeDb();
}
