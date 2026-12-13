import {
  bigint,
  boolean,
  index,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  real,
  smallint,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { config } from "@/config";
import { user } from "./auth";
import { media } from "./catalog";
import { mediaFormat, recFeedbackKind, recSection } from "./enums";

// Recommendations, docs/plan/02-database.md ("Recommendations"). Rules live in server/recs/.

const at = (name: string) => timestamp(name, { withTimezone: true });

/** One row per user once they save; no row = the defaults (05, "Preferences"). */
export const recPreference = pgTable("rec_preference", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  includeGenreIds: smallint("include_genre_ids").array().notNull().default([]),
  excludeGenreIds: smallint("exclude_genre_ids").array().notNull().default([]),
  minScore: numeric("min_score", { precision: 3, scale: 1, mode: "number" })
    .notNull()
    .default(config.recs.defaultMinScore),
  formats: mediaFormat("formats").array().notNull().default([]),
  includeNsfw: boolean("include_nsfw").notNull().default(false),
  updatedAt: at("updated_at").notNull().defaultNow(),
});

/** One generate of one section (05: persisted, so opening /discover is one indexed read). */
export const recBatch = pgTable(
  "rec_batch",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedAlwaysAsIdentity(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    section: recSection("section").notNull(),
    algoVersion: smallint("algo_version").notNull(),
    prefsSnapshot: jsonb("prefs_snapshot").$type<unknown>().notNull(),
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("rec_batch_user_section_idx").on(
      t.userId,
      t.section,
      t.createdAt.desc(),
    ),
  ],
);

export const recItem = pgTable(
  "rec_item",
  {
    batchId: bigint("batch_id", { mode: "number" })
      .notNull()
      .references(() => recBatch.id, { onDelete: "cascade" }),
    rank: smallint("rank").notNull(),
    mediaId: bigint("media_id", { mode: "number" })
      .notNull()
      .references(() => media.id, { onDelete: "cascade" }),
    score: real("score").notNull(),
    reasons: jsonb("reasons").$type<unknown>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.batchId, t.rank] })],
);

/** "Not interested": excluded from every future New section (05). */
export const recFeedback = pgTable(
  "rec_feedback",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    mediaId: bigint("media_id", { mode: "number" })
      .notNull()
      .references(() => media.id, { onDelete: "cascade" }),
    kind: recFeedbackKind("kind").notNull().default("not_interested"),
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.mediaId] })],
);

/** One row per (user, section): the next time a generate may run (02; claimed in server/recs/cooldown.ts). */
export const recCooldown = pgTable(
  "rec_cooldown",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    section: recSection("section").notNull(),
    nextAvailableAt: at("next_available_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.section] })],
);
