#!/bin/sh
# Server: data-only dump of the catalog tables for the dev PC (docs/plan/03, "Dev data"). Runs as the
# compose service `catalog-snapshot`: one dump at start, then nightly at 05:00 WIB (after the 03:00
# backup and the 03:30 refresh). `docker compose ... restart catalog-snapshot` takes one now.
# Writes $BACKUP_DIR/catalog/catalog.dump; the PC fetches it with `pnpm db:pull-catalog`.
# shortcut: whole tables, so Phase 3's private custom media rows would come along; switch media to
# `COPY (SELECT … WHERE visibility = 'public')` when custom entries land.
set -eu
umask 077
mkdir -p /backups/catalog

# Explicit list, never a pattern: a future user-data table must not slip into a dump that leaves the server.
TABLES="media media_external_id media_tag media_org media_person media_relation genre tag organization person"

snapshot() {
  out=/backups/catalog/catalog.dump
  # shellcheck disable=SC2046 # one -t per table, split on purpose
  if pg_dump -Fc --data-only $(printf -- '-t %s ' $TABLES) -f "$out.partial"; then
    mv "$out.partial" "$out"
    echo "catalog snapshot ok: $(du -h "$out" | cut -f1)"
  else
    rm -f "$out.partial"
    echo "catalog snapshot FAILED" >&2
  fi
}

seconds_until_0500_wib() { # 05:00 WIB = 22:00 UTC
  now=$(date -u +%s)
  next=$(date -u -d "$(date -u +%Y-%m-%d) 22:00:00" +%s)
  if [ "$next" -le "$now" ]; then next=$((next + 86400)); fi
  echo $((next - now))
}

snapshot
while true; do
  sleep "$(seconds_until_0500_wib)"
  snapshot
done
