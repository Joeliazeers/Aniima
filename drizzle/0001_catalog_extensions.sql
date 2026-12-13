-- Hand-written (docs/plan/02-database.md, "Search function"): extensions + the IMMUTABLE wrapper
-- that media.search_doc needs. Schema-qualified so the result can't change with search_path.
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS unaccent;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS citext;--> statement-breakpoint
CREATE FUNCTION public.media_search_doc(romaji text, english text, native text, synonyms text[])
RETURNS tsvector LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT to_tsvector('simple'::regconfig, public.unaccent('public.unaccent'::regdictionary,
    concat_ws(' ', romaji, english, native, array_to_string(synonyms, ' '))))
$$;
