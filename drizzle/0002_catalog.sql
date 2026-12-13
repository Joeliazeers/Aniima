CREATE TYPE "public"."genre_group" AS ENUM('genre', 'theme', 'demographic');--> statement-breakpoint
CREATE TYPE "public"."org_role" AS ENUM('animation_studio', 'producer', 'publisher', 'serialization');--> statement-breakpoint
CREATE TYPE "public"."person_role" AS ENUM('story', 'art', 'story_art');--> statement-breakpoint
CREATE TYPE "public"."relation_type" AS ENUM('prequel', 'sequel', 'side_story', 'adaptation', 'parent', 'alternative', 'spin_off', 'other');--> statement-breakpoint
CREATE TABLE "genre" (
	"id" smallint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "genre_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 32767 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"group" "genre_group" NOT NULL,
	CONSTRAINT "genre_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "media" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "media_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"kind" "media_kind" NOT NULL,
	"format" "media_format",
	"title_romaji" text NOT NULL,
	"title_english" text,
	"title_native" text,
	"synonyms" text[] DEFAULT '{}' NOT NULL,
	"slug" text,
	"synopsis" text,
	"status" "release_status",
	"episodes" integer,
	"chapters" integer,
	"volumes" integer,
	"duration_min" smallint,
	"season" "season",
	"season_year" smallint,
	"start_date" date,
	"end_date" date,
	"start_year" smallint,
	"end_year" smallint,
	"cover_url" text,
	"banner_url" text,
	"cover_color" text,
	"genre_ids" smallint[] DEFAULT '{}' NOT NULL,
	"score_mal" numeric(4, 2),
	"score_anilist" smallint,
	"score_display" numeric(4, 2) GENERATED ALWAYS AS (coalesce(score_mal, score_anilist / 10.0)) STORED,
	"score_bayes" numeric(5, 3),
	"popularity" integer DEFAULT 0 NOT NULL,
	"is_nsfw" boolean DEFAULT false NOT NULL,
	"visibility" "visibility" DEFAULT 'public' NOT NULL,
	"owner_id" text,
	"search_doc" "tsvector" GENERATED ALWAYS AS (public.media_search_doc(title_romaji, title_english, title_native, synonyms)) STORED,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "media_private_has_owner" CHECK (("media"."visibility" = 'private') = ("media"."owner_id" IS NOT NULL)),
	CONSTRAINT "media_anime_only_fields" CHECK ("media"."kind" = 'anime' OR ("media"."episodes" IS NULL AND "media"."season" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "media_external_id" (
	"provider" "provider" NOT NULL,
	"kind" "media_kind" NOT NULL,
	"external_id" integer NOT NULL,
	"media_id" bigint NOT NULL,
	"source_hash" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "media_external_id_provider_kind_external_id_pk" PRIMARY KEY("provider","kind","external_id")
);
--> statement-breakpoint
CREATE TABLE "media_org" (
	"media_id" bigint NOT NULL,
	"org_id" bigint NOT NULL,
	"role" "org_role" NOT NULL,
	CONSTRAINT "media_org_media_id_org_id_role_pk" PRIMARY KEY("media_id","org_id","role")
);
--> statement-breakpoint
CREATE TABLE "media_person" (
	"media_id" bigint NOT NULL,
	"person_id" bigint NOT NULL,
	"role" "person_role" NOT NULL,
	CONSTRAINT "media_person_media_id_person_id_role_pk" PRIMARY KEY("media_id","person_id","role")
);
--> statement-breakpoint
CREATE TABLE "media_relation" (
	"media_id" bigint NOT NULL,
	"related_media_id" bigint NOT NULL,
	"relation" "relation_type" NOT NULL,
	CONSTRAINT "media_relation_media_id_related_media_id_relation_pk" PRIMARY KEY("media_id","related_media_id","relation")
);
--> statement-breakpoint
CREATE TABLE "media_tag" (
	"media_id" bigint NOT NULL,
	"tag_id" bigint NOT NULL,
	"rank" smallint NOT NULL,
	CONSTRAINT "media_tag_media_id_tag_id_pk" PRIMARY KEY("media_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "organization" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "organization_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"anilist_id" integer,
	CONSTRAINT "organization_name_unique" UNIQUE("name"),
	CONSTRAINT "organization_anilist_id_unique" UNIQUE("anilist_id")
);
--> statement-breakpoint
CREATE TABLE "person" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "person_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"anilist_id" integer,
	CONSTRAINT "person_name_unique" UNIQUE("name"),
	CONSTRAINT "person_anilist_id_unique" UNIQUE("anilist_id")
);
--> statement-breakpoint
CREATE TABLE "tag" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "tag_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	CONSTRAINT "tag_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "import_run" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "import_run_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"provider" "provider" NOT NULL,
	"kind" "job_kind" NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"inserted" integer DEFAULT 0 NOT NULL,
	"updated" integer DEFAULT 0 NOT NULL,
	"skipped" integer DEFAULT 0 NOT NULL,
	"failed" integer DEFAULT 0 NOT NULL,
	"notes" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "media_external_id" ADD CONSTRAINT "media_external_id_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_org" ADD CONSTRAINT "media_org_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_org" ADD CONSTRAINT "media_org_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_person" ADD CONSTRAINT "media_person_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_person" ADD CONSTRAINT "media_person_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_relation" ADD CONSTRAINT "media_relation_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_relation" ADD CONSTRAINT "media_relation_related_media_id_media_id_fk" FOREIGN KEY ("related_media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_tag" ADD CONSTRAINT "media_tag_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_tag" ADD CONSTRAINT "media_tag_tag_id_tag_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."tag"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "media_kind_status_idx" ON "media" USING btree ("kind","status");--> statement-breakpoint
CREATE INDEX "media_season_idx" ON "media" USING btree ("kind","season_year","season") WHERE "media"."kind" = 'anime';--> statement-breakpoint
CREATE INDEX "media_rank_idx" ON "media" USING btree ("kind","score_bayes" DESC NULLS LAST) WHERE "media"."visibility" = 'public';--> statement-breakpoint
CREATE INDEX "media_genres_gin" ON "media" USING gin ("genre_ids");--> statement-breakpoint
CREATE INDEX "media_search_gin" ON "media" USING gin ("search_doc");--> statement-breakpoint
CREATE INDEX "media_title_trgm" ON "media" USING gin ("title_romaji" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "media_title_en_trgm" ON "media" USING gin ("title_english" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "media_private_owner_idx" ON "media" USING btree ("owner_id") WHERE "media"."visibility" = 'private';--> statement-breakpoint
CREATE INDEX "media_external_id_media_idx" ON "media_external_id" USING btree ("media_id");--> statement-breakpoint
CREATE INDEX "media_relation_related_idx" ON "media_relation" USING btree ("related_media_id");