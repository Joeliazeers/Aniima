CREATE TABLE "rec_cooldown" (
	"user_id" text NOT NULL,
	"section" "rec_section" NOT NULL,
	"next_available_at" timestamp with time zone NOT NULL,
	CONSTRAINT "rec_cooldown_user_id_section_pk" PRIMARY KEY("user_id","section")
);
--> statement-breakpoint
ALTER TABLE "rec_cooldown" ADD CONSTRAINT "rec_cooldown_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;