-- MAL first (docs/plan/03, 2026-12-02): MAL records must re-apply as owners. Clearing their hash makes the
-- next fetch rewrite each title (and, until then, MAL doesn't count as owner, so nothing changes yet);
-- clearing fetched_at puts every MAL ID back on the nightly catalog_enrich_mal backfill (~6 nights).
UPDATE media_external_id SET source_hash = NULL, fetched_at = NULL WHERE provider = 'mal';
