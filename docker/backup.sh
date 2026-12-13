#!/bin/sh
# Logical backups (docs/plan/08-deployment.md): pg_dump -Fc once at start (proves backups work),
# then nightly at 03:00 WIB. Keeps 7 daily + 4 weekly dumps. Off-machine copy: docs/runbook.md.
set -eu
umask 077
mkdir -p /backups/daily /backups/weekly

backup() {
  name="animangalist-$(date -u +%Y%m%dT%H%MZ).dump"
  if pg_dump -Fc -f "/backups/daily/$name.partial"; then
    mv "/backups/daily/$name.partial" "/backups/daily/$name"
    if [ "$(date -u +%u)" = 7 ]; then cp "/backups/daily/$name" /backups/weekly/; fi
    find /backups/daily -name '*.dump' -mtime +6 -delete
    find /backups/weekly -name '*.dump' -mtime +27 -delete
    echo "backup ok: $name"
  else
    rm -f "/backups/daily/$name.partial"
    echo "backup FAILED: $name" >&2
  fi
}

seconds_until_0300_wib() { # 03:00 WIB = 20:00 UTC
  now=$(date -u +%s)
  next=$(date -u -d "$(date -u +%Y-%m-%d) 20:00:00" +%s)
  if [ "$next" -le "$now" ]; then next=$((next + 86400)); fi
  echo $((next - now))
}

backup
while true; do
  sleep "$(seconds_until_0300_wib)"
  backup
done
