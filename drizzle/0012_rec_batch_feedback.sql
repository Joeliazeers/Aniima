CREATE TYPE "public"."rec_feedback_kind" AS ENUM('not_interested');--> statement-breakpoint
CREATE TABLE "rec_batch" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "rec_batch_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"user_id" text NOT NULL,
	"section" "rec_section" NOT NULL,
	"algo_version" smallint NOT NULL,
	"prefs_snapshot" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rec_feedback" (
	"user_id" text NOT NULL,
	"media_id" bigint NOT NULL,
	"kind" "rec_feedback_kind" DEFAULT 'not_interested' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rec_feedback_user_id_media_id_pk" PRIMARY KEY("user_id","media_id")
);
--> statement-breakpoint
CREATE TABLE "rec_item" (
	"batch_id" bigint NOT NULL,
	"rank" smallint NOT NULL,
	"media_id" bigint NOT NULL,
	"score" real NOT NULL,
	"reasons" jsonb NOT NULL,
	CONSTRAINT "rec_item_batch_id_rank_pk" PRIMARY KEY("batch_id","rank")
);
--> statement-breakpoint
ALTER TABLE "rec_batch" ADD CONSTRAINT "rec_batch_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_feedback" ADD CONSTRAINT "rec_feedback_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_feedback" ADD CONSTRAINT "rec_feedback_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_item" ADD CONSTRAINT "rec_item_batch_id_rec_batch_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."rec_batch"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rec_item" ADD CONSTRAINT "rec_item_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "rec_batch_user_section_idx" ON "rec_batch" USING btree ("user_id","section","created_at" DESC NULLS LAST);