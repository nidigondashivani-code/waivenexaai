#!/usr/bin/env bash
# Creates the secrets one environment needs, as one file per secret, never overwriting existing values.
#
# Usage: bash scripts/deployment/generate-secrets.sh <environment> [--k8s]
#
# Writes   infrastructure/compose/secrets/<env>/<NAME>   (mode 600; mounted by Compose at /run/secrets/<NAME>)
# With --k8s (default for development and testing) also renders Kustomize secretGenerator inputs:
#   infrastructure/kubernetes/overlays/<env>/{secrets,postgres,redis,devops,backup}.env
# Staging and production should take secrets from a secret manager (External Secrets component);
# these files are for laptops, CI and single-host installs.
#
# Integration keys (ElevenLabs, Twilio, OAuth, payments...) are created empty: fill them in by hand.
source "$(dirname "${BASH_SOURCE[0]}")/../ci/common.sh"
umask 077

[[ $# -ge 1 ]] || die "usage: $0 <environment> [--k8s]"
env="$1"; valid_env "$env"
k8s=0
[[ "$env" == development || "$env" == testing ]] && k8s=1
[[ "${2:-}" == --k8s ]] && k8s=1

dir="${COMPOSE_DIR}/secrets/${env}"
mkdir -p "$dir"
chmod 700 "$dir"
env_file="${COMPOSE_DIR}/env/${env}.env"
pg_user="$(env_value "$env_file" POSTGRES_USER)"; pg_user="${pg_user:-wavenexa}"
pg_db="$(env_value "$env_file" POSTGRES_DB)"; pg_db="${pg_db:-wavenexa}"

if git check-ignore -q "$dir/probe" 2>/dev/null; then :; else
  warn "$dir is not git-ignored: do not commit it (add 'infrastructure/compose/secrets/*/' to .gitignore)"
fi

rand() { # rand BYTES -> base64url without padding
  if has_cmd openssl; then openssl rand -base64 "$1" | tr '+/' '-_' | tr -d '=\n'
  else node -e "process.stdout.write(require('crypto').randomBytes($1).toString('base64url'))"; fi
}
sha256() {
  if has_cmd sha256sum; then printf '%s' "$1" | sha256sum | cut -d' ' -f1
  else printf '%s' "$1" | openssl dgst -sha256 -r | cut -d' ' -f1; fi
}
# put NAME VALUE: writes only when the file does not exist yet (existing secrets are never rotated here).
put() {
  local f="$dir/$1"
  if [[ -e "$f" ]]; then log "keep     $1"; return 0; fi
  printf '%s' "$2" > "$f"; chmod 600 "$f"; log "created  $1"
}
get() { cat "$dir/$1"; }

step "Secrets for '${env}' in ${dir}"
put POSTGRES_PASSWORD "$(rand 24)"
put REDIS_PASSWORD "$(rand 24)"
put JWT_ACCESS_SECRET "$(rand 48)"
put TOKEN_HASH_SECRET "$(rand 48)"
put DATA_ENCRYPTION_KEY "$(rand 32)"
put KNOWLEDGE_INGESTION_TOKEN "$(rand 32)"
put GRAFANA_ADMIN_PASSWORD "$(rand 18)"
put BACKUP_ENCRYPTION_KEY "$(rand 48)"
put DEVOPS_API_TOKEN "wnx_$(rand 32)"
put DEVOPS_API_TOKENS "admin:$(sha256 "$(get DEVOPS_API_TOKEN)")"
put DEVOPS_JWT_SECRET "$(get JWT_ACCESS_SECRET)"
put DATABASE_URL "postgresql://${pg_user}:$(get POSTGRES_PASSWORD)@postgres:5432/${pg_db}?schema=public"
put DIRECT_URL "$(get DATABASE_URL)"
put REDIS_URL "redis://:$(get REDIS_PASSWORD)@redis:6379"
for name in KNOWLEDGE_EMBEDDING_TOKEN ELEVENLABS_API_KEY TWILIO_ACCOUNT_SID TWILIO_AUTH_TOKEN \
            GOOGLE_CLIENT_SECRET MICROSOFT_CLIENT_SECRET GITHUB_CLIENT_SECRET STRIPE_SECRET_KEY \
            RAZORPAY_KEY_SECRET SUPABASE_SERVICE_ROLE_KEY GITHUB_TOKEN; do
  put "$name" ""
done
# Passwords are generated base64url, so they are safe inside URLs without encoding.

if ((k8s)); then
  overlay="${K8S_DIR}/overlays/${env}"
  if [[ ! -d "$overlay" ]]; then
    warn "no Kubernetes overlay at ${overlay}: skipping Kustomize secret files"
  else
    step "Kustomize secret inputs in ${overlay}"
    # render FILE NAME...: KEY=VALUE lines; never overwrites an existing file.
    render() {
      local out="$overlay/$1"; shift
      if [[ -e "$out" ]]; then log "keep     $out"; return 0; fi
      : > "$out"; chmod 600 "$out"
      local n; for n in "$@"; do printf '%s=%s\n' "$n" "$(get "$n")" >> "$out"; done
      log "created  $out"
    }
    render secrets.env DATABASE_URL DIRECT_URL REDIS_URL JWT_ACCESS_SECRET TOKEN_HASH_SECRET DATA_ENCRYPTION_KEY \
      KNOWLEDGE_INGESTION_TOKEN KNOWLEDGE_EMBEDDING_TOKEN ELEVENLABS_API_KEY TWILIO_ACCOUNT_SID TWILIO_AUTH_TOKEN \
      GOOGLE_CLIENT_SECRET MICROSOFT_CLIENT_SECRET GITHUB_CLIENT_SECRET STRIPE_SECRET_KEY RAZORPAY_KEY_SECRET \
      SUPABASE_SERVICE_ROLE_KEY
    if [[ ! -e "$overlay/postgres.env" ]]; then
      printf 'POSTGRES_USER=%s\nPOSTGRES_PASSWORD=%s\nPOSTGRES_DB=%s\n' "$pg_user" "$(get POSTGRES_PASSWORD)" "$pg_db" > "$overlay/postgres.env"
      chmod 600 "$overlay/postgres.env"; log "created  $overlay/postgres.env"
    fi
    render redis.env REDIS_PASSWORD
    render devops.env DEVOPS_API_TOKENS DEVOPS_JWT_SECRET GITHUB_TOKEN
    render backup.env BACKUP_ENCRYPTION_KEY
    # Grafana belongs to the per-cluster observability stack, not to an environment overlay.
    obs="${REPO_ROOT}/infrastructure/kubernetes/observability"
    if [[ ! -e "$obs/grafana.env" ]]; then
      printf 'GRAFANA_ADMIN_PASSWORD=%s\n' "$(get GRAFANA_ADMIN_PASSWORD)" > "$obs/grafana.env"
      chmod 600 "$obs/grafana.env"; log "created  $obs/grafana.env"
    fi
  fi
fi

log "Operator token for the DevOps API (store it in your password manager / CI secret store):"
log "  ${dir}/DEVOPS_API_TOKEN"
