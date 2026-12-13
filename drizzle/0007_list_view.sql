CREATE TYPE "public"."list_view" AS ENUM('table', 'grid');--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "list_view" "list_view" DEFAULT 'table' NOT NULL;