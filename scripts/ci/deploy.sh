#!/usr/bin/env bash
# Stage: Deploy.
# Usage: bash scripts/ci/deploy.sh <compose|kubernetes> <environment>
#   kubernetes: bash scripts/deployment/deploy-k8s.sh (migrations, rollout, health check, auto-rollback)
#   compose:    pulls IMAGE_TAG and recreates the stack on this host (the CI agent must run on, or have a
#               DOCKER_HOST pointing at, the target host). Migrations run in the `migrate` one-shot service.
# Env: IMAGE_REGISTRY, IMAGE_TAG (required), plus the variables of the called script.
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"
[[ $# -eq 2 ]] || die "usage: $0 <compose|kubernetes> <environment>"
target="$1" env="$2"
valid_env "$env"
STATE_DIR="${STATE_DIR:-${REPO_ROOT}/.deploy-state}"

case "$target" in
  kubernetes|k8s)
    exec bash "${REPO_ROOT}/scripts/deployment/deploy-k8s.sh" "$env" "$IMAGE_TAG" ;;
  compose)
    mkdir -p "$STATE_DIR"
    compose=(bash "${REPO_ROOT}/scripts/deployment/compose.sh" "$env")
    step "Deploy ${env}@${IMAGE_TAG} with Docker Compose"
    "${compose[@]}" pull --quiet
    if ! "${compose[@]}" up --detach --remove-orphans --wait --wait-timeout "${COMPOSE_WAIT_TIMEOUT:-600}"; then
      "${compose[@]}" ps || true
      die "compose deployment did not become healthy"
    fi
    [[ -f "${STATE_DIR}/${env}.tag" ]] && cp "${STATE_DIR}/${env}.tag" "${STATE_DIR}/${env}.previous-tag"
    printf '%s\n' "$IMAGE_TAG" > "${STATE_DIR}/${env}.tag"
    log "deployed ${env}@${IMAGE_TAG}" ;;
  *) die "unknown target '$target' (compose|kubernetes)" ;;
esac
