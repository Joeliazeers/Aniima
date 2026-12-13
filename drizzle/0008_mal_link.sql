CREATE TABLE "mal_link" (
	"user_id" text PRIMARY KEY NOT NULL,
	"mal_user_id" integer NOT NULL,
	"mal_username" text NOT NULL,
	"access_token_enc" "bytea" NOT NULL,
	"refresh_token_enc" "bytea" NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"reauth_required_at" timestamp with time zone,
	"last_import_at" timestamp with time zone,
	"last_sync_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "mal_link" ADD CONSTRAINT "mal_link_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;