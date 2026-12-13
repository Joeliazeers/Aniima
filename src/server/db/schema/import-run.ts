import {
  bigint,
  integer,
  jsonb,
  pgTable,
  timestamp,
} from "drizzle-orm/pg-core";
import { jobKind, mediaKind, provider } from "./enums";

export interface IdentityConflict {
  provider: (typeof provider.enumValues)[number];
  kind: (typeof mediaKind.enumValues)[number];
  externalId: number;
  mediaIds: number[];
  /** A split (an AniList entry of a MAL title with its own row): the MAL title, the suggested keeper. */
  keepId?: number;
}

/** A provider date whose day was past the month's end, stored clamped to its last day (02). */
export interface ClampedDate {
  provider: (typeof provider.enumValues)[number];
  kind: (typeof mediaKind.enumValues)[number];
  externalId: number;
  field: "startDate" | "endDate";
  raw: string;
}

/**
 * A record Postgres rejected (e.g. 22008, a date out of range), or an ID the provider answered with a
 * 4xx: skipped so the job could go on (03). No `kind` for an AniList seed ID (the sweep doesn't know it).
 */
export interface FailedRecord {
  provider: (typeof provider.enumValues)[number];
  kind?: (typeof mediaKind.enumValues)[number];
  externalId: number;
  error: string;
}

/**
 * The job that wrote the run, a resume cursor for paged seeds, every identity conflict (Admin → Duplicates),
 * how many dates were clamped (with the first few as examples), and every record or ID that failed alone.
 */
export interface ImportRunNotes {
  job?: string;
  cursor?: string;
  conflicts?: IdentityConflict[];
  /** MAL records the takeover guard demoted (docs/plan/03): the title keeps its owner; listed in Admin. */
  malMismatches?: { malId: number; mediaId: number }[];
  clampedDates?: { count: number; examples: ClampedDate[] };
  failedRecords?: FailedRecord[];
}

const counter = (name: string) => integer(name).notNull().default(0);

export const importRun = pgTable("import_run", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  provider: provider("provider").notNull(),
  kind: jobKind("kind").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  inserted: counter("inserted"),
  updated: counter("updated"),
  skipped: counter("skipped"),
  failed: counter("failed"),
  notes: jsonb("notes").$type<ImportRunNotes>().notNull().default({}),
});
