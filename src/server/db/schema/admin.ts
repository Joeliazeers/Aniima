import {
  bigint,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import { auditAction, auditEntity } from "./enums";

/** One line per changed field: [before, after]. Passwords never enter it. */
export type AuditDiff = Record<string, [unknown, unknown]>;

/**
 * Every admin mutation (02, "Admin / ops"). Read newest first by id (the identity follows insert order),
 * so the primary key and `(entity, id)` serve the keyset pages. The actor survives as null if deleted.
 */
export const auditLog = pgTable(
  "audit_log",
  {
    id: bigint("id", { mode: "number" })
      .primaryKey()
      .generatedAlwaysAsIdentity(),
    actorId: text("actor_id").references(() => user.id, {
      onDelete: "set null",
    }),
    action: auditAction("action").notNull(),
    entity: auditEntity("entity").notNull(),
    entityId: text("entity_id").notNull(),
    diff: jsonb("diff").$type<AuditDiff>().notNull().default({}),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_log_entity_idx").on(t.entity, t.id.desc())],
);
