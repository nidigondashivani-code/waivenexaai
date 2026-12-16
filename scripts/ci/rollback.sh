#!/usr/bin/env bash
# Stage: Rollback (runs when Deploy or Health Check fails).
# Usage: bash scripts/ci/rollback.sh <compose|kubernetes> <environment>
#   kubernetes: restores the Deployment revisions recorded before the failed deploy
#               (.deploy-state/<env>.revisions), or goes back one revision when no record exists.
#   compose:    redeploys PREVIOUS_IMAGE_TAG, or the tag recorded by the last successful deploy.
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"
[[ $# -eq 2 ]] || die "usage: $0 <compose|kubernetes> <environment>"
target="$1" env="$2"
valid_env "$env"
STATE_DIR="${STATE_DIR:-${REPO_ROOT}/.deploy-state}"

case "$target" in
  kubernetes|k8s)
    state="${STATE_DIR}/${env}.revisions"
    if [[ -f "$state" ]]; then exec bash "${REPO_ROOT}/scripts/deployment/rollback-k8s.sh" "$env" "$state"
    else exec bash "${REPO_ROOT}/scripts/deployment/rollback-k8s.sh" "$env"; fi ;;
  compose)
    previous="${PREVIOUS_IMAGE_TAG:-}"
    if [[ -z "$previous" ]]; then
      # deploy.sh writes <env>.tag only after success, so after a failed deploy it still names the last good release.
      for f in "${STATE_DIR}/${env}.tag" "${STATE_DIR}/${env}.previous-tag"; do
        if [[ -f "$f" ]] && [[ "$(cat "$f")" != "$IMAGE_TAG" ]]; then previous="$(cat "$f")"; break; fi
      done
    fi
    [[ -n "$previous" ]] || die "no previous release known: set PREVIOUS_IMAGE_TAG"
    step "Roll back ${env} to ${previous}"
    IMAGE_TAG="$previous" exec bash "${REPO_ROOT}/scripts/deployment/compose.sh" "$env" up --detach --remove-orphans --wait ;;
  *) die "unknown target '$target' (compose|kubernetes)" ;;
esac
