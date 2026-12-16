#!/usr/bin/env bash
# Shared helpers for every CI/CD script. Source it; do not run it.
#   source "$(dirname "${BASH_SOURCE[0]}")/common.sh"
#
# The image list below is the single source of truth for what the platform builds, scans, pushes and deploys.
# GitHub Actions, GitLab CI, Azure DevOps and Jenkins all call these scripts, so none of them repeats it.

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
export REPO_ROOT
cd "$REPO_ROOT"

DOCKER_DIR="infrastructure/docker"
COMPOSE_DIR="infrastructure/compose"
K8S_DIR="infrastructure/kubernetes"
ENVIRONMENTS=(development testing staging production)

# name|dockerfile|target ("-" = last stage)
IMAGES=(
  "api|${DOCKER_DIR}/api.Dockerfile|runtime"
  "api-migrate|${DOCKER_DIR}/api.Dockerfile|migrate"
  "web|${DOCKER_DIR}/web.Dockerfile|-"
  "knowledge-ingestion|${DOCKER_DIR}/knowledge-ingestion.Dockerfile|-"
  "gateway|${DOCKER_DIR}/gateway.Dockerfile|-"
  "devops-service|${DOCKER_DIR}/devops-service.Dockerfile|-"
  "backup|${DOCKER_DIR}/backup.Dockerfile|-"
)

IMAGE_REGISTRY="${IMAGE_REGISTRY:-wavenexa}"
IMAGE_TAG="${IMAGE_TAG:-$(git rev-parse --short=12 HEAD 2>/dev/null || echo dev)}"
export IMAGE_REGISTRY IMAGE_TAG

_ts() { date -u +%Y-%m-%dT%H:%M:%SZ; }
log()  { printf '%s [INFO]  %s\n' "$(_ts)" "$*" >&2; }
warn() { printf '%s [WARN]  %s\n' "$(_ts)" "$*" >&2; }
die()  { printf '%s [ERROR] %s\n' "$(_ts)" "$*" >&2; exit 1; }
step() { printf '\n%s ==> %s\n' "$(_ts)" "$*" >&2; }

# require_env VAR...  fails when any variable is unset or empty.
require_env() {
  local missing=()
  for v in "$@"; do [[ -n "${!v:-}" ]] || missing+=("$v"); done
  ((${#missing[@]} == 0)) || die "missing required environment variable(s): ${missing[*]}"
}

require_cmd() { command -v "$1" >/dev/null 2>&1 || die "required command not found: $1"; }
has_cmd() { command -v "$1" >/dev/null 2>&1; }

# docker_available: true when a Docker daemon answers (not just the CLI).
docker_available() { has_cmd docker && docker info >/dev/null 2>&1; }

valid_env() {
  local e
  for e in "${ENVIRONMENTS[@]}"; do [[ "$1" == "$e" ]] && return 0; done
  die "unknown environment '$1' (expected: ${ENVIRONMENTS[*]})"
}

# image_ref NAME -> registry/wavenexa-NAME:TAG
image_ref() { printf '%s/wavenexa-%s:%s' "$IMAGE_REGISTRY" "$1" "$IMAGE_TAG"; }

# image_names -> one image name per line
image_names() { local i; for i in "${IMAGES[@]}"; do printf '%s\n' "${i%%|*}"; done; }

# env_value FILE KEY -> value of KEY in a dotenv file (last wins, quotes stripped), empty when absent.
env_value() {
  local file="$1" key="$2"
  [[ -f "$file" ]] || return 0
  sed -n -E "s/^[[:space:]]*${key}=(.*)$/\1/p" "$file" | tail -n1 | sed -E 's/^"(.*)"$/\1/; s/^'"'"'(.*)'"'"'$/\1/'
}

# retry ATTEMPTS DELAY CMD...  exponential backoff (delay doubles, capped at 60 s).
retry() {
  local attempts="$1" delay="$2" n=1; shift 2
  until "$@"; do
    ((n >= attempts)) && return 1
    warn "attempt $n/$attempts failed: $*; retrying in ${delay}s"
    sleep "$delay"; n=$((n + 1)); delay=$((delay * 2 > 60 ? 60 : delay * 2))
  done
}
