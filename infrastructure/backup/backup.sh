#!/usr/bin/env bash
# backup.sh <target>   target: postgres | redis | files | knowledge | models | config | logs | all
# Produces <remote>/<target>/<id>.<kind>.zst[.enc] + <id>.sha256 + <id>.json and a local manifest:
#   {id,target,startedAt,finishedAt,status,sizeBytes,location,checksum}   status: succeeded | failed | skipped
# "all" = postgres knowledge redis files config logs (+ models when BACKUP_INCLUDE_MODELS=1).
source "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/lib.sh"

# produce TARGET -> writes the uncompressed stream to stdout; returns 3 when the source is not configured.
produce() {
  case "$1" in
    postgres)  pg_dump --dbname="$(pg_url)" --format=custom --no-owner --no-privileges --compress=0 ;;
    knowledge)
      local args=() t
      for t in "${KNOWLEDGE_TABLES[@]}"; do args+=(--table="public.${t}"); done
      pg_dump --dbname="$(pg_url)" --format=custom --no-owner --no-privileges --compress=0 --data-only "${args[@]}" ;;
    redis)
      [[ -n "${REDIS_URL:-}" ]] || return 3
      local tmp="${BACKUP_WORK_DIR}/redis.rdb"
      redis-cli -u "$REDIS_URL" --no-auth-warning --rdb "$tmp" >&2 || return 1
      cat "$tmp" || return 1
      rm -f "$tmp" ;;
    files)     [[ -d "$STORAGE_DIR" ]] || return 3; tar -C "$STORAGE_DIR" -cf - . ;;
    models)    [[ -d "$OLLAMA_MODELS_DIR" ]] || return 3; tar -C "$OLLAMA_MODELS_DIR" -cf - . ;;
    logs)      [[ -d "$LOKI_DATA_DIR" ]] || return 3; tar -C "$LOKI_DATA_DIR" -cf - . ;;
    config)
      local dirs=() d
      for d in $CONFIG_DIRS; do [[ -d "$d" ]] && dirs+=("$d"); done
      ((${#dirs[@]})) || return 3
      tar -cf - "${dirs[@]}" ;;
    *) die "unknown target '$1'" ;;
  esac
}

ext_for() { case "$1" in postgres|knowledge) echo dump ;; redis) echo rdb ;; *) echo tar ;; esac; }

backup_one() {
  local target="$1" id started artifact ext size checksum location rc=0
  id="$(new_id "$target")"; started="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  ext="$(ext_for "$target").zst"; [[ -n "${BACKUP_ENCRYPTION_KEY:-}" ]] && ext="${ext}.enc"
  mkdir -p "$BACKUP_WORK_DIR"
  artifact="${BACKUP_WORK_DIR}/${id}.${ext}"
  log "backup ${target} started (${id})"

  if ! produce_check "$target"; then
    warn "backup ${target} skipped: source not configured"
    write_manifest "$id" "$target" "$started" skipped 0 "" ""
    return 0
  fi
  set +e
  ( set -o pipefail; produce "$target" | zstd -q -T0 -"${BACKUP_ZSTD_LEVEL:-10}" | encrypt > "$artifact" )
  rc=$?
  set -e
  if ((rc != 0)); then
    rm -f "$artifact"; write_manifest "$id" "$target" "$started" failed 0 "" ""
    warn "backup ${target} failed (exit ${rc})"; return 1
  fi

  size="$(stat -c %s "$artifact")"
  checksum="$(sha256sum "$artifact" | cut -d' ' -f1)"
  printf '%s  %s\n' "$checksum" "$(basename "$artifact")" > "${BACKUP_WORK_DIR}/${id}.sha256"
  location="$(remote_dir "$target")/$(basename "$artifact")"
  if ! rclone copyto --quiet "$artifact" "$location" || ! rclone copyto --quiet "${BACKUP_WORK_DIR}/${id}.sha256" "$(remote_dir "$target")/${id}.sha256"; then
    rm -f "$artifact" "${BACKUP_WORK_DIR}/${id}.sha256"
    write_manifest "$id" "$target" "$started" failed "$size" "" "sha256:${checksum}"
    warn "upload of ${id} to $(remote_dir "$target") failed"; return 1
  fi
  rm -f "$artifact" "${BACKUP_WORK_DIR}/${id}.sha256"
  write_manifest "$id" "$target" "$started" succeeded "$size" "$location" "sha256:${checksum}"
  log "backup ${target} succeeded: ${location} (${size} bytes)"
  prune "$target"
}

# produce_check TARGET: 0 when the target's source exists (used to tell "not configured" from "failed").
produce_check() {
  case "$1" in
    redis) [[ -n "${REDIS_URL:-}" ]] ;;
    files) [[ -d "$STORAGE_DIR" ]] ;;
    models) [[ -d "$OLLAMA_MODELS_DIR" ]] ;;
    logs) [[ -d "$LOKI_DATA_DIR" ]] ;;
    config) local d; for d in $CONFIG_DIRS; do [[ -d "$d" ]] && return 0; done; return 1 ;;
    *) return 0 ;;
  esac
}

[[ $# -eq 1 ]] || die "usage: backup.sh <postgres|redis|files|knowledge|models|config|logs|all>"
case "$1" in
  all)
    targets=(postgres knowledge redis files config logs)
    [[ "${BACKUP_INCLUDE_MODELS:-0}" == 1 ]] && targets+=(models)
    failures=0
    for t in "${targets[@]}"; do backup_one "$t" || failures=$((failures + 1)); done
    ((failures == 0)) || die "${failures} backup target(s) failed" ;;
  postgres|redis|files|knowledge|models|config|logs) backup_one "$1" ;;
  *) die "unknown target '$1'" ;;
esac
