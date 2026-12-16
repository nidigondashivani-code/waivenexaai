#!/usr/bin/env bash
# Stage: Push Images. Pushes images built locally by build-images.sh (PUSH=0).
# Registry login happens before this script (CI-specific: docker/login-action, `docker login`, OIDC...).
# Usage: push-images.sh [image ...]   Env: IMAGE_REGISTRY, IMAGE_TAG, TARGET_ENV
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"
require_cmd docker
[[ "$IMAGE_REGISTRY" != wavenexa ]] || die "set IMAGE_REGISTRY to a real registry before pushing"
selected=("$@")
((${#selected[@]})) || mapfile -t selected < <(image_names)
for name in "${selected[@]}"; do
  ref="$(image_ref "$name")"
  step "Push $ref"
  retry 3 5 docker push "$ref"
  if [[ "$name" == web && -n "${TARGET_ENV:-}" ]]; then retry 3 5 docker push "${ref}-${TARGET_ENV}"; fi
done
