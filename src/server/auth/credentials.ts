import { z } from "zod";
import { config } from "@/config";
import { COMMON_PASSWORDS } from "./common-passwords";

// Registration rules (docs/plan/04-features.md §4.1). Enforced on the server in Better Auth's
// sign-up hook; the forms only mirror them as HTML constraints.

/** Route segments and staff-sounding names nobody may register. Admin accounts come from scripts/seed-admin.ts. */
const RESERVED_USERNAMES = new Set([
  "admin",
  "administrator",
  "animangalist",
  "anime",
  "api",
  "browse",
  "discover",
  "help",
  "home",
  "list",
  "login",
  "logout",
  "manga",
  "mod",
  "moderator",
  "register",
  "root",
  "search",
  "settings",
  "staff",
  "support",
  "system",
]);

/** Stored usernames: lowercase letters, digits, underscore (input is lowercased first). */
const USERNAME_PATTERN = "[a-z0-9_]+";

/** The register form's HTML `pattern`: the same rule before lowercasing. */
export const USERNAME_INPUT_PATTERN = "[A-Za-z0-9_]+";

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(
    config.auth.usernameMinLength,
    `Use at least ${String(config.auth.usernameMinLength)} characters.`,
  )
  .max(
    config.auth.usernameMaxLength,
    `Use at most ${String(config.auth.usernameMaxLength)} characters.`,
  )
  .regex(
    new RegExp(`^${USERNAME_PATTERN}$`),
    "Use only letters, numbers and underscores.",
  );

const passwordSchema = z
  .string()
  .min(
    config.auth.passwordMinLength,
    `Use at least ${String(config.auth.passwordMinLength)} characters.`,
  )
  .refine(
    (p) => !COMMON_PASSWORDS.has(p.toLowerCase()),
    "That password is too common. Pick another.",
  );

/** A username someone may pick, at sign-up or (through Better Auth's update-user) later. */
const newUsernameSchema = usernameSchema.refine(
  (u) => !RESERVED_USERNAMES.has(u),
  "That username is reserved.",
);

/** What Better Auth's update-user may change (its `name` is our display name); anything else, image too, is refused. */
export const updateUserSchema = z.strictObject({
  username: newUsernameSchema.optional(),
  name: z
    .string()
    .trim()
    .min(1, "Enter a display name.")
    .max(config.auth.displayNameMaxLength)
    .optional(),
});

export const registerSchema = z.strictObject({
  username: newUsernameSchema,
  password: passwordSchema,
  displayName: z
    .string()
    .trim()
    .max(config.auth.displayNameMaxLength)
    .optional()
    .transform((s) => s || undefined),
});

/**
 * Better Auth requires a unique email per user; v1 has none (04 §4.1), so each user gets one under the
 * reserved `.invalid` TLD (RFC 2606), which no mail system delivers to.
 */
export function syntheticEmail(username: string): string {
  return `${username}@users.invalid`;
}

/** What Better Auth's sign-up endpoint receives: its `name` is our display name. */
export function signUpBody({
  username,
  password,
  displayName,
}: {
  username: string;
  password: string;
  displayName?: string;
}) {
  return {
    username,
    password,
    name: displayName ?? username,
    email: syntheticEmail(username),
  };
}
