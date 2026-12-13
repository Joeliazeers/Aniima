CREATE TABLE "rec_preference" (
	"user_id" text PRIMARY KEY NOT NULL,
	"include_genre_ids" smallint[] DEFAULT '{}' NOT NULL,
	"exclude_genre_ids" smallint[] DEFAULT '{}' NOT NULL,
	"min_score" numeric(3, 1) DEFAULT 7 NOT NULL,
	"formats" "media_format"[] DEFAULT '{}' NOT NULL,
	"include_nsfw" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rec_preference" ADD CONSTRAINT "rec_preference_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;