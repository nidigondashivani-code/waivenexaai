#!/usr/bin/env bash
# Backup container entrypoint (runs after the secrets-env shim has exported *_FILE secrets).
#   cron                       long-running scheduler (Compose); schedules from BACKUP_SCHEDULE_<TARGET>
#   run <target>               one backup now (Kubernetes CronJobs, manual runs)
#   restore <target> <id>      restore a backup
# Default schedules (UTC, cron syntax); set a variable to "" (or "off") to disable that target:
#   BACKUP_SCHEDULE_POSTGRES  "0 2 * * *"     BACKUP_SCHEDULE_KNOWLEDGE "30 2 * * *"
#   BACKUP_SCHEDULE_REDIS     "0 */6 * * *"   BACKUP_SCHEDULE_FILES     "0 3 * * *"
#   BACKUP_SCHEDULE_CONFIG    "0 4 * * 0"     BACKUP_SCHEDULE_LOGS      "0 5 * * 0"
#   BACKUP_SCHEDULE_MODELS    "off"
set -euo pipefail
here="$(dirname "$(readlink -f "$0")")"

case "${1:-cron}" in
  run)     shift; exec "${here}/backup.sh" "$@" ;;
  restore) shift; exec "${here}/restore.sh" "$@" ;;
  cron)
    crontab="${BACKUP_WORK_DIR:-/tmp/backup}/crontab"
    mkdir -p "$(dirname "$crontab")"
    : > "$crontab"
    declare -A defaults=([POSTGRES]="0 2 * * *" [KNOWLEDGE]="30 2 * * *" [REDIS]="0 */6 * * *"
      [FILES]="0 3 * * *" [CONFIG]="0 4 * * 0" [LOGS]="0 5 * * 0" [MODELS]="off")
    for t in POSTGRES KNOWLEDGE REDIS FILES CONFIG LOGS MODELS; do
      var="BACKUP_SCHEDULE_${t}"
      schedule="${!var-${defaults[$t]}}"
      [[ -z "$schedule" || "$schedule" == off ]] && continue
      printf '%s %s/backup.sh %s\n' "$schedule" "$here" "${t,,}" >> "$crontab"
    done
    echo "{\"level\":\"log\",\"service\":\"backup\",\"msg\":\"scheduler started\",\"jobs\":$(wc -l < "$crontab")}" >&2
    cat "$crontab" >&2
    exec supercronic -json "$crontab" ;;
  *) exec "$@" ;;
esac
