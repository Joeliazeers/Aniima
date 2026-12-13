import { sql } from "drizzle-orm";
import {
  bigint,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import { jobKind, jobState } from "./enums";

// MAL user integration, docs/plan/02-database.md ("mal_link"). Tokens are AES-256-GCM (lib/crypto.ts).

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });
const at = (name: string) => timestamp(name, { withTimezone: true });

export const malLink = pgTable("mal_link", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  malUserId: integer("mal_user_id").notNull(),
  malUsername: text("mal_username").notNull(),
  accessTokenEnc: bytea("access_token_enc").notNull(),
  refreshTokenEnc: bytea("refresh_token_enc").notNull(),
  expiresAt: at("expires_at").notNull(),
  /** Set when a refresh failed: the UI asks to link again (03, Linking step 5). */
  reauthRequiredAt: at("reauth_required_at"),
  lastImportAt: at("last_import_at"),
  lastSyncAt: at("last_sync_at"),
  createdAt: at("created_at").notNull().defaultNow(),
});

/**
 * User-visible job status (02, "user_job"); pg-boss holds the queue. `params` carries the job's input
 * (import source, uploaded entries, sync policy), `report` its outcome (counts, the dry-run diff).
 */
export const userJob = pgTable(
  "user_job",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedAlwaysAsIdentity(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: jobKind("kind").notNull(),
    state: jobState("state").notNull().default("queued"),
    params: jsonb("params").$type<unknown>().notNull().default({}),
    total: integer("total").notNull().default(0),
    done: integer("done").notNull().default(0),
    errors: jsonb("errors").$type<UserJobError[]>().notNull().default([]),
    report: jsonb("report").$type<unknown>(),
    createdAt: at("created_at").notNull().defaultNow(),
    finishedAt: at("finished_at"),
  },
  (t) => [
    // One running import/sync per user, enforced by the DB (02).
    uniqueIndex("user_job_one_active_idx")
      .on(t.userId, t.kind)
      .where(sql`${t.state} IN ('queued', 'running')`),
    index("user_job_user_created_idx").on(t.userId, t.createdAt.desc()),
  ],
);

/** One entry the job couldn't take, shown to the user. */
export interface UserJobError {
  kind: "anime" | "manga";
  /** The provider's own ID (the name predates AniList imports). */
  malId: number;
  provider?: "mal" | "anilist";
  title?: string;
  error: string;
}
