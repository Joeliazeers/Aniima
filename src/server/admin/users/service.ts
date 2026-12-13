import { randomBytes } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { config } from "@/config";
import { logger } from "@/lib/logger";
import * as repo from "./repo";

// Admin → Users rules (04 §4.2: disable/enable, one-time password reset, rec cooldown reset).

export async function usersTable(query: {
  q?: string;
  after?: repo.UserCursor;
}) {
  const rows = await repo.usersPage(query);
  const more = rows.length > config.admin.pageSize;
  const page = more ? rows.slice(0, -1) : rows;
  const last = page.at(-1);
  return {
    rows: page,
    next: more && last ? { createdAt: last.createdAt, id: last.id } : undefined,
  };
}

export type UserActionResult =
  | { ok: true; password?: string }
  | { ok: false; error: "not_found" | "self" | "no_password_login" };

/** The admin can't lock themselves out: no disable or password reset on their own account. */
async function target(
  actorId: string,
  id: string,
  guardSelf: "guard_self" | "allow_self",
) {
  if (guardSelf === "guard_self" && id === actorId) return "self" as const;
  return (await repo.findUserRole(id)) ? null : ("not_found" as const);
}

export async function disableUser(
  actorId: string,
  id: string,
): Promise<UserActionResult> {
  const refused = await target(actorId, id, "guard_self");
  if (refused) return { ok: false, error: refused };
  await repo.setDisabled(id, new Date(), actorId);
  logger.info({ actorId, userId: id }, "admin disabled a user");
  return { ok: true };
}

export async function enableUser(
  actorId: string,
  id: string,
): Promise<UserActionResult> {
  const refused = await target(actorId, id, "allow_self");
  if (refused) return { ok: false, error: refused };
  await repo.setDisabled(id, null, actorId);
  return { ok: true };
}

/** 04 §4.2: a random temporary password, shown to the admin once and never stored or logged in clear. */
export async function resetPassword(
  actorId: string,
  id: string,
): Promise<UserActionResult> {
  const refused = await target(actorId, id, "guard_self");
  if (refused) return { ok: false, error: refused };
  const password = randomBytes(config.admin.tempPasswordBytes).toString(
    "base64url",
  );
  if (!(await repo.setPasswordHash(id, await hashPassword(password), actorId)))
    return { ok: false, error: "no_password_login" };
  logger.info({ actorId, userId: id }, "admin reset a password");
  return { ok: true, password };
}

export async function resetCooldown(
  actorId: string,
  id: string,
): Promise<UserActionResult> {
  const refused = await target(actorId, id, "allow_self");
  if (refused) return { ok: false, error: refused };
  await repo.clearCooldowns(id, actorId);
  return { ok: true };
}
