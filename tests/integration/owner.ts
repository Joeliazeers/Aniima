import { sql } from "drizzle-orm";
import { db } from "@/server/db/client";

/** media.owner_id references "user": private fixtures need this row to exist first. */
export async function insertOwner() {
  await db().execute(
    sql`INSERT INTO "user" (id, display_name, email, username) VALUES ('u1', 'u1', 'u1@users.invalid', 'u1') ON CONFLICT DO NOTHING`,
  );
}
