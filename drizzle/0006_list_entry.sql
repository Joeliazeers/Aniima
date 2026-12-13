CREATE TABLE "list_entry" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "list_entry_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"user_id" text NOT NULL,
	"media_id" bigint NOT NULL,
	"status" "list_status" NOT NULL,
	"progress" integer DEFAULT 0 NOT NULL,
	"progress_volumes" integer DEFAULT 0 NOT NULL,
	"total_override" integer,
	"score" smallint,
	"repeat_count" smallint DEFAULT 0 NOT NULL,
	"is_repeating" boolean DEFAULT false NOT NULL,
	"started_at" date,
	"finished_at" date,
	"notes" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"mal_synced_at" timestamp with time zone,
	CONSTRAINT "list_entry_user_media_key" UNIQUE("user_id","media_id"),
	CONSTRAINT "list_entry_counts" CHECK ("list_entry"."progress" >= 0 AND "list_entry"."progress_volumes" >= 0 AND "list_entry"."repeat_count" >= 0),
	CONSTRAINT "list_entry_total_override" CHECK ("list_entry"."total_override" > 0),
	CONSTRAINT "list_entry_score" CHECK ("list_entry"."score" BETWEEN 1 AND 10),
	CONSTRAINT "list_entry_notes" CHECK (char_length("list_entry"."notes") <= 2000)
);
--> statement-breakpoint
ALTER TABLE "list_entry" ADD CONSTRAINT "list_entry_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "list_entry" ADD CONSTRAINT "list_entry_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "list_entry_user_status_idx" ON "list_entry" USING btree ("user_id","status","updated_at" DESC NULLS LAST);