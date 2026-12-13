import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import {
  genreGroup,
  mediaFormat,
  mediaKind,
  orgRole,
  personRole,
  provider,
  relationType,
  releaseStatus,
  season,
  visibility,
} from "./enums";
import { user } from "./auth";

/** A YouTube video a provider lists for a title; the id was validated at import (11 chars). */
export interface MediaVideo {
  youtubeId: string;
  title: string;
}

/** An official streaming page for a title (AniList externalLinks, type STREAMING). */
export interface StreamingLink {
  site: string;
  /** http(s) only, checked at import. */
  url: string;
  /** AniList's site logo (s4.anilist.co), or null. */
  icon: string | null;
  /** The site's brand color, `#rrggbb`, or null. */
  color: string | null;
}

// Catalog tables, docs/plan/02-database.md ("Catalog").

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

const id = () =>
  bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity();
const mediaRef = (name: string) =>
  bigint(name, { mode: "number" })
    .notNull()
    .references(() => media.id, { onDelete: "cascade" });
const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
};

export const media = pgTable(
  "media",
  {
    id: id(),
    kind: mediaKind("kind").notNull(),
    format: mediaFormat("format"),
    titleRomaji: text("title_romaji").notNull(),
    titleEnglish: text("title_english"),
    titleNative: text("title_native"),
    synonyms: text("synonyms")
      .array()
      .notNull()
      .default(sql`'{}'`),
    slug: text("slug"),
    synopsis: text("synopsis"),
    status: releaseStatus("status"),
    episodes: integer("episodes"),
    chapters: integer("chapters"),
    volumes: integer("volumes"),
    durationMin: smallint("duration_min"),
    season: season("season"),
    seasonYear: smallint("season_year"),
    startDate: date("start_date"),
    endDate: date("end_date"),
    startYear: smallint("start_year"),
    endYear: smallint("end_year"),
    coverUrl: text("cover_url"),
    bannerUrl: text("banner_url"),
    // Anime PV: the YouTube video id AniList lists (other hosts are not embedded).
    trailerYoutubeId: text("trailer_youtube_id"),
    /** MAL's PVs (anime): the trailer the detail page shows first; AniList's trailer is the fallback. */
    malVideos: jsonb("mal_videos").$type<MediaVideo[]>(),
    /** AniList's official STREAMING links (anime): the detail page's "Watch on" logos. */
    streamingLinks: jsonb("streaming_links").$type<StreamingLink[]>(),
    coverColor: text("cover_color"),
    genreIds: smallint("genre_ids")
      .array()
      .notNull()
      .default(sql`'{}'`),
    scoreMal: numeric("score_mal", { precision: 4, scale: 2, mode: "number" }),
    scoreAnilist: smallint("score_anilist"),
    scoreDisplay: numeric("score_display", {
      precision: 4,
      scale: 2,
      mode: "number",
    }).generatedAlwaysAs(sql`coalesce(score_mal, score_anilist / 10.0)`),
    scoreBayes: numeric("score_bayes", {
      precision: 5,
      scale: 3,
      mode: "number",
    }),
    popularity: integer("popularity").notNull().default(0),
    isNsfw: boolean("is_nsfw").notNull().default(false),
    visibility: visibility("visibility").notNull().default("public"),
    ownerId: text("owner_id").references(() => user.id, {
      onDelete: "cascade",
    }),
    searchDoc: tsvector("search_doc").generatedAlwaysAs(
      sql`public.media_search_doc(title_romaji, title_english, title_native, synonyms)`,
    ),
    ...timestamps,
  },
  (t) => [
    check(
      "media_private_has_owner",
      sql`(${t.visibility} = 'private') = (${t.ownerId} IS NOT NULL)`,
    ),
    check(
      "media_anime_only_fields",
      sql`${t.kind} = 'anime' OR (${t.episodes} IS NULL AND ${t.season} IS NULL)`,
    ),
    index("media_kind_status_idx").on(t.kind, t.status),
    index("media_season_idx")
      .on(t.kind, t.seasonYear, t.season)
      .where(sql`${t.kind} = 'anime'`),
    index("media_rank_idx")
      .on(t.kind, t.scoreBayes.desc())
      .where(sql`${t.visibility} = 'public'`),
    // Browse sorts (docs/plan/02, "Indexes summary"): keyset order = index order, so page 1 is an index range scan.
    index("media_popularity_idx")
      .on(t.kind, t.popularity.desc(), t.id.desc())
      .where(sql`${t.visibility} = 'public'`),
    index("media_start_idx")
      .on(t.kind, t.startDate.desc(), t.id.desc())
      .where(sql`${t.visibility} = 'public' AND ${t.startDate} IS NOT NULL`),
    index("media_score_idx")
      .on(t.kind, t.scoreDisplay.desc())
      .where(sql`${t.visibility} = 'public' AND ${t.scoreDisplay} IS NOT NULL`),
    index("media_start_year_idx")
      .on(t.kind, t.startYear)
      .where(sql`${t.visibility} = 'public'`),
    index("media_genres_gin").using("gin", t.genreIds),
    index("media_search_gin").using("gin", t.searchDoc),
    index("media_title_trgm").using("gin", t.titleRomaji.op("gin_trgm_ops")),
    index("media_title_en_trgm").using(
      "gin",
      t.titleEnglish.op("gin_trgm_ops"),
    ),
    index("media_private_owner_idx")
      .on(t.ownerId)
      .where(sql`${t.visibility} = 'private'`),
  ],
);

export const mediaExternalId = pgTable(
  "media_external_id",
  {
    provider: provider("provider").notNull(),
    kind: mediaKind("kind").notNull(),
    externalId: integer("external_id").notNull(),
    mediaId: mediaRef("media_id"),
    // Null for a cross-ID learned from another provider until this provider is fetched itself.
    sourceHash: text("source_hash"),
    // Last time a job fetched this ID from its provider (even when nothing changed): refresh order and progress.
    fetchedAt: timestamp("fetched_at", { withTimezone: true }),
    updatedAt: timestamps.updatedAt,
  },
  (t) => [
    primaryKey({ columns: [t.provider, t.kind, t.externalId] }),
    index("media_external_id_media_idx").on(t.mediaId),
  ],
);

export const genre = pgTable("genre", {
  id: smallint("id").primaryKey().generatedAlwaysAsIdentity(),
  name: text("name").notNull().unique(),
  group: genreGroup("group").notNull(),
});

export const tag = pgTable("tag", {
  id: id(),
  name: text("name").notNull().unique(),
});

export const mediaTag = pgTable(
  "media_tag",
  {
    mediaId: mediaRef("media_id"),
    tagId: bigint("tag_id", { mode: "number" })
      .notNull()
      .references(() => tag.id),
    rank: smallint("rank").notNull(),
  },
  (t) => [primaryKey({ columns: [t.mediaId, t.tagId] })],
);

export const organization = pgTable("organization", {
  id: id(),
  name: text("name").notNull().unique(),
  anilistId: integer("anilist_id").unique(),
});

export const mediaOrg = pgTable(
  "media_org",
  {
    mediaId: mediaRef("media_id"),
    orgId: bigint("org_id", { mode: "number" })
      .notNull()
      .references(() => organization.id),
    role: orgRole("role").notNull(),
  },
  (t) => [primaryKey({ columns: [t.mediaId, t.orgId, t.role] })],
);

export const person = pgTable("person", {
  id: id(),
  name: text("name").notNull().unique(),
  anilistId: integer("anilist_id").unique(),
});

export const mediaPerson = pgTable(
  "media_person",
  {
    mediaId: mediaRef("media_id"),
    personId: bigint("person_id", { mode: "number" })
      .notNull()
      .references(() => person.id),
    role: personRole("role").notNull(),
  },
  (t) => [primaryKey({ columns: [t.mediaId, t.personId, t.role] })],
);

export const mediaRelation = pgTable(
  "media_relation",
  {
    mediaId: mediaRef("media_id"),
    relatedMediaId: mediaRef("related_media_id"),
    relation: relationType("relation").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.mediaId, t.relatedMediaId, t.relation] }),
    // Readers query both directions (02, media_relation).
    index("media_relation_related_idx").on(t.relatedMediaId),
  ],
);
