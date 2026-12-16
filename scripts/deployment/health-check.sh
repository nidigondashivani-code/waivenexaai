#!/usr/bin/env bash
# Post-deploy health check through the public entry point (gateway), with retries and backoff.
#
# Usage: bash scripts/deployment/health-check.sh [base-url]
# Env:
#   HEALTH_URL           base URL of the gateway (default http://localhost:8080; arg 1 wins)
#   HEALTH_ATTEMPTS      attempts per endpoint (default 10), HEALTH_DELAY first delay in seconds (default 3)
#   DEVOPS_API_TOKEN     when set, also checks the aggregated cluster health from the DevOps API
#   DEVOPS_URL           base URL of the DevOps API (default: HEALTH_URL)
#   HEALTH_INSECURE=1    accept self-signed TLS certificates (staging)
source "$(dirname "${BASH_SOURCE[0]}")/../ci/common.sh"
require_cmd curl

base="${1:-${HEALTH_URL:-http://localhost:8080}}"; base="${base%/}"
attempts="${HEALTH_ATTEMPTS:-10}"
delay="${HEALTH_DELAY:-3}"
curl_opts=(--silent --show-error --fail --max-time 10 --output /dev/null --write-out '%{http_code} %{time_total}s')
[[ "${HEALTH_INSECURE:-0}" == 1 ]] && curl_opts+=(--insecure)

probe() { # probe NAME URL [extra curl args...]
  local name="$1" url="$2" out; shift 2
  out="$(curl "${curl_opts[@]}" "$@" "$url" 2>&1)" || { warn "$name: $url -> ${out:-no response}"; return 1; }
  log "$name: OK ($out)"
}

failures=0
check() { retry "$attempts" "$delay" probe "$@" || failures=$((failures + 1)); }

step "Health check ${base}"
check "gateway"         "${base}/healthz"
check "api liveness"    "${base}/api/v1/health"
check "api readiness"   "${base}/api/v1/health/db"
check "web"             "${base}/robots.txt"
if [[ -n "${DEVOPS_API_TOKEN:-}" ]]; then
  devops="${DEVOPS_URL:-$base}"; devops="${devops%/}"
  check "cluster health" "${devops}/api/v1/devops/cluster/health" -H "Authorization: Bearer ${DEVOPS_API_TOKEN}"
fi

((failures == 0)) || die "health check failed for ${failures} endpoint(s)"
log "all health checks passed"
