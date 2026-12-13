import { randomUUID } from "node:crypto";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/server/db/client";
import * as schema from "@/server/db/schema";
import { account, user, userRole } from "@/server/db/schema";

/** Better Auth's storage: its own tables, through Drizzle, on the shared pool. */
export function authDatabase() {
  return drizzleAdapter(db(), { provider: "pg", schema });
}

/** Whether an admin has disabled this account (also false for no such user: Better Auth decides that). */
export async function isUserDisabled(id: string): Promise<boolean> {
  const [row] = await db()
    .select({ disabledAt: user.disabledAt })
    .from(user)
    .where(eq(user.id, id));
  return Boolean(row?.disabledAt);
}

/** Better Auth's provider id for a username/password login. */
const CREDENTIAL_PROVIDER = "credential";

interface CredentialUser {
  username: string;
  name: string;
  email: string;
  role: (typeof userRole.enumValues)[number];
  passwordHash: string;
}

/**
 * Creates the user with a password login, or (same username) sets its role and password and re-enables it.
 * Written straight to Better Auth's tables in the shape its sign-up leaves, so its sign-in accepts them.
 */
export async function upsertCredentialUser(u: CredentialUser): Promise<string> {
  return db().transaction(async (tx) => {
    const [row] = await tx
      .insert(user)
      .values({
        id: randomUUID(),
        username: u.username,
        name: u.name,
        email: u.email,
        role: u.role,
      })
      .onConflictDoUpdate({
        target: user.username,
        set: { role: u.role, disabledAt: null, updatedAt: sql`now()` },
      })
      .returning({ id: user.id });
    if (!row) throw new Error(`upsert of user ${u.username} returned no row`);

    const updated = await tx
      .update(account)
      .set({ password: u.passwordHash, updatedAt: sql`now()` })
      .where(
        and(
          eq(account.userId, row.id),
          eq(account.providerId, CREDENTIAL_PROVIDER),
        ),
      )
      .returning({ id: account.id });
    if (updated.length === 0) {
      await tx.insert(account).values({
        id: randomUUID(),
        accountId: row.id,
        providerId: CREDENTIAL_PROVIDER,
        userId: row.id,
        password: u.passwordHash,
      });
    }
    return row.id;
  });
}
