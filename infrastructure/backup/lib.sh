#!/usr/bin/env bash
# Shared functions for backup.sh / restore.sh (sourced, not executed).
#
# Configuration (environment; *_FILE variants are resolved by the secrets-env entrypoint shim):
#   DATABASE_URL            postgres target (Prisma-style ?schema= params are stripped for libpq)
#   REDIS_URL               redis target, e.g. redis://:password@redis:6379
#   STORAGE_DIR             uploaded files + voice recordings          (default /data/storage)
#   OLLAMA_MODELS_DIR       Ollama model store                         (default /data/models)
#   LOKI_DATA_DIR           Loki chunks/index                          (default /data/loki)
#   CONFIG_DIRS             space-separated config directories         (default /config)
#   BACKUP_REMOTE           rclone destination: local path (/backups) or remote:path
#                           (s3:bucket/wavenexa/prod, azureblob:container/prod, gcs:bucket/prod, spaces:...)
#                           Remotes are configured with RCLONE_CONFIG_<NAME>_* variables  (default /backups)
#   BACKUP_MANIFEST_DIR     local manifest directory read by devops-service (default /var/lib/wavenexa/backups/manifests)
#   BACKUP_RETENTION_DAYS   prune backups older than this (default 14; 0 = keep forever)
#   BACKUP_ENCRYPTION_KEY   when set, artifacts are encrypted (AES-256-CBC, PBKDF2 200k iterations)
#   BACKUP_WORK_DIR         scratch space (default /tmp/backup)
#   APP_ENV                 recorded in manifests

set -euo pipefail

STORAGE_DIR="${STORAGE_DIR:-/data/storage}"
OLLAMA_MODELS_DIR="${OLLAMA_MODELS_DIR:-/data/models}"
LOKI_DATA_DIR="${LOKI_DATA_DIR:-/data/loki}"
CONFIG_DIRS="${CONFIG_DIRS:-/config}"
BACKUP_REMOTE="${BACKUP_REMOTE:-/backups}"; BACKUP_REMOTE="${BACKUP_REMOTE%/}"
BACKUP_MANIFEST_DIR="${BACKUP_MANIFEST_DIR:-/var/lib/wavenexa/backups/manifests}"
BACKUP_RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
BACKUP_WORK_DIR="${BACKUP_WORK_DIR:-/tmp/backup}"
PBKDF2_ITER=200000

# Knowledge Platform tables (Prisma @@map names of the Knowledge* and Voice*Knowledge* models).
KNOWLEDGE_TABLES=(knowledge_bases collections documents document_versions chunks embeddings faq_items
  search_logs retrieval_logs knowledge_settings knowledge_audit_events voice_knowledge_sources voice_agent_knowledge)

_ts() { date -u +%Y-%m-%dT%H:%M:%SZ; }
# JSON log lines so Alloy/Loki index them like the other services.
log()  { jq -cn --arg t "$(_ts)" --arg m "$*" '{level:"log",time:$t,service:"backup",msg:$m}' >&2; }
warn() { jq -cn --arg t "$(_ts)" --arg m "$*" '{level:"warn",time:$t,service:"backup",msg:$m}' >&2; }
die()  { jq -cn --arg t "$(_ts)" --arg m "$*" '{level:"error",time:$t,service:"backup",msg:$m}' >&2; exit 1; }

# libpq rejects Prisma's ?schema= / ?pgbouncer= parameters: keep only sslmode.
pg_url() {
  [[ -n "${DATABASE_URL:-}" ]] || die "DATABASE_URL is not set"
  local base="${DATABASE_URL%%\?*}" query="" ssl
  [[ "$DATABASE_URL" == *\?* ]] && query="${DATABASE_URL#*\?}"
  ssl="$(printf '%s' "$query" | tr '&' '\n' | grep -E '^sslmode=' || true)"
  if [[ -n "$ssl" ]]; then printf '%s?%s' "$base" "$ssl"; else printf '%s' "$base"; fi
}

new_id() { printf '%s-%s' "$1" "$(date -u +%Y%m%dT%H%M%SZ)"; }

# Remote layout: <BACKUP_REMOTE>/<target>/<id>.<ext>   + <id>.sha256 + <id>.json
remote_dir() { printf '%s/%s' "$BACKUP_REMOTE" "$1"; }

encrypt() { # stdin -> stdout
  if [[ -n "${BACKUP_ENCRYPTION_KEY:-}" ]]; then
    openssl enc -aes-256-cbc -salt -pbkdf2 -iter "$PBKDF2_ITER" -pass env:BACKUP_ENCRYPTION_KEY
  else cat; fi
}
decrypt() { # stdin -> stdout, by artifact extension
  if [[ "$1" == *.enc ]]; then
    [[ -n "${BACKUP_ENCRYPTION_KEY:-}" ]] || die "backup is encrypted but BACKUP_ENCRYPTION_KEY is not set"
    openssl enc -d -aes-256-cbc -pbkdf2 -iter "$PBKDF2_ITER" -pass env:BACKUP_ENCRYPTION_KEY
  else cat; fi
}

# write_manifest ID TARGET STARTED STATUS SIZE LOCATION CHECKSUM -> local manifest dir (+ remote copy on success)
write_manifest() {
  local id="$1" target="$2" started="$3" status="$4" size="$5" location="$6" checksum="$7"
  mkdir -p "$BACKUP_MANIFEST_DIR"
  local file="${BACKUP_MANIFEST_DIR}/${id}.json"
  jq -n --arg id "$id" --arg target "$target" --arg startedAt "$started" --arg finishedAt "$(_ts)" \
    --arg status "$status" --argjson sizeBytes "${size:-0}" --arg location "$location" --arg checksum "$checksum" \
    '{id:$id,target:$target,startedAt:$startedAt,finishedAt:$finishedAt,status:$status,sizeBytes:$sizeBytes,
      location:(if $location == "" then null else $location end),checksum:(if $checksum == "" then null else $checksum end)}' > "$file"
  if [[ "$status" == succeeded ]]; then rclone copyto --quiet "$file" "$(remote_dir "$target")/${id}.json"; fi
}

# latest_id TARGET -> newest backup id on the remote
latest_id() {
  rclone lsf --files-only --include '*.sha256' "$(remote_dir "$1")" 2>/dev/null | sed 's/\.sha256$//' | sort | tail -n1
}

prune() { # prune TARGET
  ((BACKUP_RETENTION_DAYS > 0)) || return 0
  rclone delete --quiet --min-age "${BACKUP_RETENTION_DAYS}d" "$(remote_dir "$1")" || warn "retention prune failed for $1"
  find "$BACKUP_MANIFEST_DIR" -name "$1-*.json" -mtime "+${BACKUP_RETENTION_DAYS}" -delete 2>/dev/null || true
}
