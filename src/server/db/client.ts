import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { config } from "@/config";
import { env } from "@/lib/env";
import * as schema from "./schema";

let instance: ReturnType<typeof createDb> | undefined;
let poolMax: number = config.db.webPoolMax;

/** The worker runs with a smaller pool (docs/plan/07); call before the first db(). */
export function setPoolMax(max: number) {
  if (instance) throw new Error("setPoolMax after the pool was created");
  poolMax = max;
}

function createDb() {
  const sql = postgres(env().DATABASE_URL, {
    max: poolMax,
    connect_timeout: config.db.connectTimeoutSeconds,
  });
  return drizzle(sql, { schema });
}

/** Created on first use so importing a repo never needs DATABASE_URL (e.g. during `next build`). */
export function db() {
  instance ??= createDb();
  return instance;
}

/** Graceful shutdown: lets in-flight queries finish, then closes the pool. */
export async function closeDb() {
  await instance?.$client.end();
  instance = undefined;
}
