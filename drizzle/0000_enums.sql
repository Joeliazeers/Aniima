CREATE TYPE "public"."job_kind" AS ENUM('mal_import', 'mal_sync', 'catalog_refresh', 'catalog_seed');--> statement-breakpoint
CREATE TYPE "public"."job_state" AS ENUM('queued', 'running', 'succeeded', 'failed', 'partial');--> statement-breakpoint
CREATE TYPE "public"."list_status" AS ENUM('current', 'planning', 'completed', 'dropped', 'paused');--> statement-breakpoint
CREATE TYPE "public"."media_format" AS ENUM('tv', 'tv_short', 'movie', 'ova', 'ona', 'special', 'music', 'manga', 'manhwa', 'manhua', 'novel', 'light_novel', 'one_shot', 'doujin');--> statement-breakpoint
CREATE TYPE "public"."media_kind" AS ENUM('anime', 'manga');--> statement-breakpoint
CREATE TYPE "public"."provider" AS ENUM('mal', 'anilist', 'anidb', 'kitsu', 'offline_db', 'manual');--> statement-breakpoint
CREATE TYPE "public"."rec_section" AS ENUM('new_anime', 'new_manga', 'rewatch_anime', 'reread_manga');--> statement-breakpoint
CREATE TYPE "public"."release_status" AS ENUM('not_yet_released', 'releasing', 'finished', 'hiatus', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."season" AS ENUM('winter', 'spring', 'summer', 'fall');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('user', 'admin');--> statement-breakpoint
CREATE TYPE "public"."visibility" AS ENUM('public', 'private');