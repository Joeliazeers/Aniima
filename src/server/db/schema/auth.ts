import {
  bigint,
  boolean,
  customType,
  date,
  index,
  integer,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { listView, userRole } from "./enums";

// Better Auth's tables (docs/plan/02-database.md, "Auth"). Property names are the field names Better Auth
// reads through the Drizzle adapter; the column names follow our snake_case convention.

const citext = customType<{ data: string }>({ dataType: () => "citext" });

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  /** Better Auth's `name`: the optional display name (the username when none was given). */
  name: text("display_name").notNull(),
  /** Synthetic `<username>@users.invalid` until email lands (docs/plan/04 §4.1); never shown. */
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("avatar_url"),
  username: citext("username").notNull().unique(),
  role: userRole("role").notNull().default("user"),
  birthdate: date("birthdate"),
  showAge: boolean("show_age").notNull().default(false),
  showNsfw: boolean("show_nsfw").notNull().default(false),
  /** Private = only the owner sees the profile page and its stats (docs/plan/04 §4.4). */
  profilePublic: boolean("profile_public").notNull().default(true),
  listView: listView("list_view").notNull().default("table"),
  /** ISO 3166 alpha-2, from config.streaming.regionChoices; null = guess from the browser (settings). */
  region: text("region"),
  disabledAt: timestamp("disabled_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

const userId = () =>
  text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" });

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: userId(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: userId(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", {
      withTimezone: true,
    }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
      withTimezone: true,
    }),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("account_user_idx").on(t.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

/** Better Auth's limiter storage (04 §4.1): one row per `ip|path`, pruned by Better Auth itself. */
export const rateLimit = pgTable("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});
