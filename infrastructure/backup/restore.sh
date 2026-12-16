#!/usr/bin/env bash
# restore.sh <target> <backup-id|latest>
# Downloads <remote>/<target>/<id>.*, verifies the sha256, decrypts, decompresses and restores:
#   postgres   pg_restore --clean --if-exists --single-transaction into DATABASE_URL (whole database)
#   knowledge  TRUNCATE the knowledge tables, then a data-only restore in one transaction
#   redis      Redis cannot load an RDB while running: the file is written to REDIS_RESTORE_DIR
#              (default /data/redis-restore/dump.rdb); stop Redis, replace dump.rdb in its data volume,
#              remove the appendonlydir (AOF wins over RDB at start-up), start Redis.
#   files      extracted over STORAGE_DIR (uploads + voice recordings)
#   models     extracted over OLLAMA_MODELS_DIR (restart Ollama afterwards)
#   logs       extracted over LOKI_DATA_DIR (stop Loki first)
#   config     extracted to RESTORE_DIR (default /tmp/restore/config) for review: config is applied from git
# Stop the writers (api, api-voice, worker, ai-worker) before restoring postgres/knowledge/files.
source "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/lib.sh"

[[ $# -eq 2 ]] || die "usage: restore.sh <postgres|redis|files|knowledge|models|config|logs> <backup-id|latest>"
target="$1" id="$2"
case "$target" in postgres|redis|files|knowledge|models|config|logs) ;; *) die "unknown target '$target'" ;; esac

dir="$(remote_dir "$target")"
if [[ "$id" == latest ]]; then
  id="$(latest_id "$target" || true)"
  [[ -n "$id" ]] || die "no ${target} backups found in ${dir}"
fi
[[ "$id" == "${target}-"* ]] || die "backup id '${id}' does not belong to target '${target}'"

work="${BACKUP_WORK_DIR}/restore-${id}"
mkdir -p "$work"
trap 'rm -rf "$work"' EXIT

log "restore ${target} from ${id}"
artifact="$(rclone lsf --files-only "$dir" | grep -E "^${id}\.[a-z]+\.zst(\.enc)?$" | head -n1 || true)"
[[ -n "$artifact" ]] || die "artifact for ${id} not found in ${dir}"
rclone copyto --quiet "${dir}/${artifact}" "${work}/${artifact}"
rclone copyto --quiet "${dir}/${id}.sha256" "${work}/${id}.sha256"
( cd "$work" && sha256sum -c --status "${id}.sha256" ) || die "checksum mismatch for ${artifact}: refusing to restore"
log "checksum verified"

stream() { decrypt "$artifact" < "${work}/${artifact}" | zstd -q -d -c; }

case "$target" in
  postgres)
    stream > "${work}/db.dump"
    pg_restore --dbname="$(pg_url)" --clean --if-exists --no-owner --no-privileges --single-transaction --exit-on-error "${work}/db.dump" ;;
  knowledge)
    stream > "${work}/db.dump"
    tables="$(printf 'public.%s,' "${KNOWLEDGE_TABLES[@]}")"; tables="${tables%,}"
    # TRUNCATE + data load in one transaction: on any error nothing changes.
    { printf 'BEGIN;\nTRUNCATE %s;\n' "$tables"
      pg_restore --data-only --no-owner --no-privileges --file=- "${work}/db.dump"
      printf 'COMMIT;\n'; } | psql --dbname="$(pg_url)" --set ON_ERROR_STOP=1 --quiet ;;
  redis)
    out="${REDIS_RESTORE_DIR:-/data/redis-restore}"; mkdir -p "$out"
    stream > "${out}/dump.rdb"
    log "wrote ${out}/dump.rdb: stop redis, copy it over dump.rdb in the redis data volume, delete appendonlydir/, start redis" ;;
  files)  mkdir -p "$STORAGE_DIR"; stream | tar -C "$STORAGE_DIR" -xf - ;;
  models) mkdir -p "$OLLAMA_MODELS_DIR"; stream | tar -C "$OLLAMA_MODELS_DIR" -xf - ;;
  logs)   mkdir -p "$LOKI_DATA_DIR"; stream | tar -C "$LOKI_DATA_DIR" -xf - ;;
  config)
    out="${RESTORE_DIR:-/tmp/restore/config}"; mkdir -p "$out"
    stream | tar -C "$out" -xf -
    log "configuration extracted to ${out} for review" ;;
esac
log "restore ${target} from ${id} complete"
