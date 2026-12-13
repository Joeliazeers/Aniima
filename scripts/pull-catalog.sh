#!/usr/bin/env bash
# Dev PC: load the server's nightly catalog snapshot into the local dev DB (docs/plan/03, "Dev data").
#   pnpm db:pull-catalog              fetch over Tailscale with the read-only backup key, then restore
#   pnpm db:pull-catalog <file.dump>  restore a dump you already have
# Needs `pnpm db:migrate` first (the dump is data only, for the same schema version). Replaces the
# local catalog tables in one transaction: on any error the local DB is left as it was.
# Only ever talks to the local dev database (.env DATABASE_URL, which must point at localhost), never to
# the server's. The dev DB is native Postgres 18 on Windows (docs/plan/08, Main PC); pg_restore and psql come
# from its bin directory, rsync from MSYS2.
set -euo pipefail
cd "$(dirname "$0")/.."

url=$(grep -E '^DATABASE_URL=' .env | cut -d= -f2-)
[[ $url == *@localhost:* || $url == *@127.0.0.1:* ]] || { echo "pull-catalog: DATABASE_URL is not local" >&2; exit 1; }
pgbin=${PG_BIN:-"/c/Program Files/PostgreSQL/18/bin"}
[[ -x $pgbin/psql.exe || -x $pgbin/psql ]] || pgbin=$(dirname "$(command -v psql)")
msys=/c/msys64/usr/bin
rsync=${RSYNC:-$([[ -x $msys/rsync.exe ]] && echo "$msys/rsync" || echo rsync)}
# MSYS2's rsync must use MSYS2's ssh (Git's is built on another runtime).
ssh=${RSYNC_SSH:-$([[ -x $msys/ssh.exe ]] && echo "$msys/ssh" || echo ssh)}

host=${CATALOG_HOST:-jee@your-server}
key=${CATALOG_KEY:-$HOME/.ssh/animangalist_backup}
dump=${1:-$HOME/backups/animangalist/catalog/catalog.dump}

if [[ -z ${1:-} ]]; then
  mkdir -p "$(dirname "$dump")"
  # rrsync on the server roots this key at BACKUP_DIR (docs/runbook.md, off-machine copy). IdentitiesOnly: an ssh-agent key would log in unrestricted, outside that root.
  "$rsync" -a -e "$ssh -i $key -o BatchMode=yes -o IdentitiesOnly=yes -o UserKnownHostsFile=$HOME/.ssh/known_hosts" "$host:catalog/catalog.dump" "$dump"
fi
[[ -s $dump ]] || { echo "pull-catalog: no dump at $dump" >&2; exit 1; }

tables="media, media_external_id, media_tag, media_org, media_person, media_relation, genre, tag, organization, person"
{
  echo "BEGIN;"
  # CASCADE also empties rows that point at the catalog (later: demo list entries; pnpm seed:dev restores them).
  echo "TRUNCATE $tables RESTART IDENTITY CASCADE;"
  "$pgbin/pg_restore" --data-only --disable-triggers --no-owner -f - "$dump"
  echo "COMMIT;"
} | "$pgbin/psql" -q -o /dev/null -v ON_ERROR_STOP=1 "$url"

"$pgbin/psql" -At "$url" -c "SELECT kind, count(*) FROM media GROUP BY kind ORDER BY kind" |
  sed 's/^/restored: /'
