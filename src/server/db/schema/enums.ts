import { pgEnum } from "drizzle-orm/pg-core";

// Single source for enums (docs/plan/02-database.md). Derive TS unions with `(typeof x.enumValues)[number]`.

export const mediaKind = pgEnum("media_kind", ["anime", "manga"]);

export const mediaFormat = pgEnum("media_format", [
  "tv",
  "tv_short",
  "movie",
  "ova",
  "ona",
  "special",
  "music",
  "manga",
  "manhwa",
  "manhua",
  "novel",
  "light_novel",
  "one_shot",
  "doujin",
]);

export const releaseStatus = pgEnum("release_status", [
  "not_yet_released",
  "releasing",
  "finished",
  "hiatus",
  "cancelled",
]);

export const season = pgEnum("season", ["winter", "spring", "summer", "fall"]);

export const visibility = pgEnum("visibility", ["public", "private"]);

export const listStatus = pgEnum("list_status", [
  "current",
  "planning",
  "completed",
  "dropped",
  "paused",
]);

/** How /list shows entries, remembered per user (docs/plan/04 §4.3). */
export const listView = pgEnum("list_view", ["table", "grid", "list"]);

export const userRole = pgEnum("user_role", ["user", "admin"]);

export const provider = pgEnum("provider", [
  "mal",
  "anilist",
  "anidb",
  "kitsu",
  "offline_db",
  "manual",
]);

export const recSection = pgEnum("rec_section", [
  "new_anime",
  "new_manga",
  "rewatch_anime",
  "reread_manga",
]);

/** Recommendation feedback (02, "rec_feedback"); one kind in v1. */
export const recFeedbackKind = pgEnum("rec_feedback_kind", ["not_interested"]);

export const jobKind = pgEnum("job_kind", [
  "mal_import",
  "mal_sync",
  "catalog_refresh",
  "catalog_seed",
  "catalog_quick_add",
]);

export const jobState = pgEnum("job_state", [
  "queued",
  "running",
  "succeeded",
  "failed",
  "partial",
]);

export const genreGroup = pgEnum("genre_group", [
  "genre",
  "theme",
  "demographic",
]);

export const orgRole = pgEnum("org_role", [
  "animation_studio",
  "producer",
  "publisher",
  "serialization",
]);

export const personRole = pgEnum("person_role", ["story", "art", "story_art"]);

export const relationType = pgEnum("relation_type", [
  "prequel",
  "sequel",
  "side_story",
  "adaptation",
  "parent",
  "alternative",
  "spin_off",
  "other",
]);

/** What an admin did (02, "Admin / ops": audit_log). */
export const auditAction = pgEnum("audit_action", [
  "create",
  "update",
  "delete",
  "retry",
  "disable",
  "enable",
  "reset_password",
  "reset_cooldown",
  "merge",
  "promote",
  "run",
]);

/** What it was done to; `entity_id` is that row's id as text (a pg-boss job: `queue/uuid`). */
export const auditEntity = pgEnum("audit_entity", ["media", "user", "job"]);
