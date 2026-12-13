import { sql } from "drizzle-orm";
import type { RecSection, RecTx } from "./repo";

/**
 * The 6-hour limit (docs/plan/02 "rec_cooldown", 05): one atomic statement, so a double click or two
 * tabs can't both pass. Runs inside the generate's transaction: a failed or empty generate rolls the
 * claim back. Returns the new next-available time, or null while the section is still cooling down.
 */
export async function claimCooldown(
  tx: RecTx,
  userId: string,
  section: RecSection,
  hours: number,
): Promise<Date | null> {
  const [row] = await tx.execute<{ next: string }>(sql`
    INSERT INTO rec_cooldown (user_id, section, next_available_at)
    VALUES (${userId}, ${section}::rec_section, now() + make_interval(hours => ${hours}))
    ON CONFLICT (user_id, section) DO UPDATE
      SET next_available_at = excluded.next_available_at
      WHERE rec_cooldown.next_available_at <= now()
    RETURNING next_available_at AS next`);
  return row ? new Date(row.next) : null;
}
