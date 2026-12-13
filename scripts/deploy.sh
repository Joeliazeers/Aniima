#!/usr/bin/env bash
# Build images for the latest main and (re)start the prod stack. On the server, from the repo root:
#   ./scripts/deploy.sh
# Rollback: TAG=<older short sha> docker compose -f docker/compose.yaml --env-file .env up -d
set -euo pipefail

# Everything runs from main(), so a `git pull` that rewrites this file cannot change it mid-run.
main() {
  cd "$(dirname "$0")/.."
  [[ -f .env ]] || die "missing .env: cp .env.example .env and fill it in (docs/runbook.md)"
  [[ -n $(env_value POSTGRES_PASSWORD) ]] || die "POSTGRES_PASSWORD is empty in .env"

  local pg_dir backup_dir
  pg_dir=$(env_value PG_DATA_DIR)
  backup_dir=$(env_value BACKUP_DIR)
  for dir in "$pg_dir" "$backup_dir"; do
    # Docker would silently create a missing bind-mount dir on the root disk (e.g. SSD not mounted).
    [[ -n $dir && -d $dir ]] || die "'$dir' does not exist: create it on the right disk first"
  done
  if [[ $(env_value ALLOW_SINGLE_DISK) == 1 ]]; then
    cat >&2 <<'EOF'

!!! ALLOW_SINGLE_DISK=1: the database and its backups share one disk; a disk failure loses both.
!!! Only the off-machine copy on the PC survives that (docs/runbook.md). Check it is recent:
!!!   ls -lt ~/backups/animangalist/daily | head -3        (on the PC, in WSL)

EOF
  elif [[ $(stat -c %d "$pg_dir") == "$(stat -c %d "$backup_dir")" ]]; then
    die "PG_DATA_DIR and BACKUP_DIR are on the same disk; backups must survive a disk failure" \
      "(a one-disk server: ALLOW_SINGLE_DISK=1 plus the off-machine copy, docs/runbook.md)"
  fi

  git pull --ff-only
  local tag
  tag=$(git rev-parse --short HEAD)
  for target in web worker; do
    docker build -f docker/Dockerfile --target "$target" -t "animangalist-$target:$tag" .
  done

  # Smoke-start: with no env the worker must die in env validation. A bare ESM import that tsx and
  # vitest resolve but plain Node does not (ERR_MODULE_NOT_FOUND) would otherwise restart-loop it in prod.
  local smoke
  smoke=$(docker run --rm "animangalist-worker:$tag" 2>&1 </dev/null || true)
  [[ $smoke == *ZodError* ]] || die "worker image does not reach env validation: ${smoke:0:400}"

  export TAG=$tag
  # Migrate before `up`: `up` stops the old web before its migrate gate runs, so a failed
  # migration there leaves the site down. Here it stops the deploy with the old web serving.
  compose run --rm migrate || die "migration failed; $tag not deployed, the old version still serves"
  # `up` itself fails when db never gets healthy or migrate exits non-zero; show logs then too.
  if ! { compose up -d --remove-orphans && wait_for_health; }; then
    compose ps -a
    compose logs --tail=50 db migrate web
    die "$tag is not healthy on 127.0.0.1:3100"
  fi
  # Only now: :latest is what an untagged `compose up` (Dockge, manual) starts, so keep it last-good.
  for target in web worker; do docker tag "animangalist-$target:$tag" "animangalist-$target:latest"; done
  echo "deployed $tag"
}

compose() { docker compose -f docker/compose.yaml --env-file .env "$@"; }
env_value() { sed -n "s/^$1=//p" .env | tail -n 1; }
die() {
  echo "deploy: $*" >&2
  exit 1
}

wait_for_health() {
  for _ in $(seq 60); do
    curl -fsS http://127.0.0.1:3100/api/health >/dev/null 2>&1 && return 0
    sleep 2
  done
  return 1
}

main "$@"
