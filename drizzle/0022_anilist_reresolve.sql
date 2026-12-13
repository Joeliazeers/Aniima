-- MAL first rollout (docs/runbook.md "MAL-first rollout", step 1): make every AniList ID due, so one manual
-- catalog_refresh_finished re-resolves every AniList record and lists every AniList split of a MAL title in
-- Admin -> Duplicates. Without it, the job skips IDs fetched in the last refreshFinishedStaleDays (25).
UPDATE media_external_id SET fetched_at = NULL WHERE provider = 'anilist';
