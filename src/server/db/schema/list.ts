import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";
import { config } from "@/config";
import { user } from "./auth";
import { media } from "./catalog";
import { listStatus } from "./enums";

// User list, docs/plan/02-database.md ("User data"). Rules live in server/list/service.ts.

export const listEntry = pgTable(
  "list_entry",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedAlwaysAsIdentity(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    // NO ACTION, not RESTRICT: same refusal for a plain media delete, but checked at statement end, so
    // deleting a user cascades through their custom media and their entries for it in either order.
    mediaId: bigint("media_id", { mode: "number" })
      .notNull()
      .references(() => media.id),
    status: listStatus("status").notNull(),
    progress: integer("progress").notNull().default(0),
    progressVolumes: integer("progress_volumes").notNull().default(0),
    totalOverride: integer("total_override"),
    score: smallint("score"),
    repeatCount: smallint("repeat_count").notNull().default(0),
    isRepeating: boolean("is_repeating").notNull().default(false),
    startedAt: date("started_at"),
    finishedAt: date("finished_at"),
    notes: text("notes"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    malSyncedAt: timestamp("mal_synced_at", { withTimezone: true }),
  },
  (t) => [
    // Also the recommendation anti-join's index (user_id, media_id): plan 02's INCLUDE index waits for
    // Phase 6's EXPLAIN (Drizzle can't declare INCLUDE).
    unique("list_entry_user_media_key").on(t.userId, t.mediaId),
    check(
      "list_entry_counts",
      sql`${t.progress} >= 0 AND ${t.progressVolumes} >= 0 AND ${t.repeatCount} >= 0`,
    ),
    check("list_entry_total_override", sql`${t.totalOverride} > 0`),
    check(
      "list_entry_score",
      sql`${t.score} BETWEEN ${sql.raw(String(config.list.scoreMin))} AND ${sql.raw(String(config.list.scoreMax))}`,
    ),
    check(
      "list_entry_notes",
      sql`char_length(${t.notes}) <= ${sql.raw(String(config.list.notesMaxLength))}`,
    ),
    index("list_entry_user_status_idx").on(
      t.userId,
      t.status,
      t.updatedAt.desc(),
    ),
  ],
);
