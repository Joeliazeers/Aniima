import { and, desc, eq, ilike, sql, type SQL } from "drizzle-orm";
import { config } from "@/config";
import { db } from "@/server/db/client";
import { account, recCooldown, session, user } from "@/server/db/schema";
import { insertAudit } from "../repo";

// Admin → Users (DESIGN.md "Admin"): the keyset table and the audited account actions.

export interface UserCursor {
  createdAt: Date;
  id: string;
}

/** `pageSize + 1` users, newest first; `q` matches the start of the username. */
export function usersPage(query: { q?: string; after?: UserCursor }) {
  const where: (SQL | undefined)[] = [];
  if (query.q)
    where.push(ilike(user.username, `${query.q.replace(/[\\%_]/g, "\\$&")}%`));
  // The cursor is a JS Date (milliseconds) and created_at has microseconds: order and compare on the
  // truncated value, so two sign-ups in one millisecond are neither skipped nor shown twice.
  const at = sql`date_trunc('milliseconds', ${user.createdAt})`;
  if (query.after)
    where.push(
      sql`(${at}, ${user.id}) < (${query.after.createdAt.toISOString()}::timestamptz, ${query.after.id})`,
    );
  return db()
    .select({
      id: user.id,
      username: user.username,
      name: user.name,
      role: user.role,
      createdAt: user.createdAt,
      disabledAt: user.disabledAt,
      entries: sql<number>`(SELECT count(*)::int FROM list_entry WHERE list_entry.user_id = "user".id)`,
    })
    .from(user)
    .where(and(...where))
    .orderBy(desc(at), desc(user.id))
    .limit(config.admin.pageSize + 1);
}

export async function findUserRole(id: string) {
  const [row] = await db()
    .select({ role: user.role, disabledAt: user.disabledAt })
    .from(user)
    .where(eq(user.id, id));
  return row ?? null;
}

/** Disabling also ends every session, so the user is signed out on the next request. */
export async function setDisabled(
  id: string,
  disabledAt: Date | null,
  actorId: string,
) {
  await db().transaction(async (tx) => {
    const [before] = await tx
      .select({ disabledAt: user.disabledAt })
      .from(user)
      .where(eq(user.id, id))
      .for("update");
    if (!before) return;
    await tx
      .update(user)
      .set({ disabledAt, updatedAt: sql`now()` })
      .where(eq(user.id, id));
    if (disabledAt) await tx.delete(session).where(eq(session.userId, id));
    await insertAudit(
      {
        actorId,
        action: disabledAt ? "disable" : "enable",
        entity: "user",
        entityId: id,
        diff: { disabled_at: [before.disabledAt, disabledAt] },
      },
      tx,
    );
  });
}

/** A new password hash for the credential login, every session ended. False = no password login. */
export async function setPasswordHash(
  id: string,
  hash: string,
  actorId: string,
) {
  return db().transaction(async (tx) => {
    const updated = await tx
      .update(account)
      .set({ password: hash, updatedAt: sql`now()` })
      .where(and(eq(account.userId, id), eq(account.providerId, "credential")))
      .returning({ id: account.id });
    if (!updated.length) return false;
    await tx.delete(session).where(eq(session.userId, id));
    // No diff: neither password ever enters the audit log.
    await insertAudit(
      { actorId, action: "reset_password", entity: "user", entityId: id },
      tx,
    );
    return true;
  });
}

/** Clears every section's cooldown (05: only an admin can). Returns the sections that were cooling. */
export async function clearCooldowns(id: string, actorId: string) {
  return db().transaction(async (tx) => {
    const cleared = await tx
      .delete(recCooldown)
      .where(eq(recCooldown.userId, id))
      .returning({
        section: recCooldown.section,
        next: recCooldown.nextAvailableAt,
      });
    const cooling = cleared
      .filter((c) => c.next > new Date())
      .map((c) => c.section);
    await insertAudit(
      {
        actorId,
        action: "reset_cooldown",
        entity: "user",
        entityId: id,
        diff: { cooling: [cooling, []] },
      },
      tx,
    );
    return cooling;
  });
}
