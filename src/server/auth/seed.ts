import { hashPassword } from "better-auth/crypto";
import { syntheticEmail, usernameSchema } from "./credentials";
import { upsertCredentialUser } from "./repo";

interface SeedUser {
  username: string;
  password: string;
  role: "user" | "admin";
  displayName?: string;
}

/**
 * Idempotent: creates the user, or resets its role and password (docs/plan/04 §4.2). Skips the sign-up
 * rules on purpose (the admin's username is reserved for everyone else), but not the username format.
 */
export async function ensureUser(seed: SeedUser): Promise<string> {
  const username = usernameSchema.parse(seed.username);
  return upsertCredentialUser({
    username,
    name: seed.displayName ?? username,
    email: syntheticEmail(username),
    role: seed.role,
    passwordHash: await hashPassword(seed.password),
  });
}
