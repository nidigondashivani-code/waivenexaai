#!/usr/bin/env bash
# Stage: Build Containers. Builds every image in common.sh's IMAGES list with BuildKit.
#
# Usage: build-images.sh [image ...]          (default: all images)
# Env:
#   IMAGE_REGISTRY  registry/namespace, e.g. ghcr.io/acme (default wavenexa)
#   IMAGE_TAG       tag (default: git short sha)
#   TARGET_ENV      environment whose public URLs are baked into the web image (default development);
#                   the web image is tagged <tag>-<env> as well as <tag> for that environment
#   PUSH            1 = push while building (adds SBOM + provenance attestations)
#   PLATFORMS       e.g. linux/amd64,linux/arm64 (default: builder's native platform)
#   CACHE_REF       registry ref for build cache (type=registry), optional
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"
require_cmd docker

TARGET_ENV="${TARGET_ENV:-development}"
valid_env "$TARGET_ENV"
ENV_FILE="${COMPOSE_DIR}/env/${TARGET_ENV}.env"
PUSH="${PUSH:-0}"
REVISION="$(git rev-parse HEAD 2>/dev/null || echo unknown)"
CREATED="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
SOURCE_URL="${SOURCE_URL:-$(git config --get remote.origin.url 2>/dev/null || echo unknown)}"

selected=("$@")
((${#selected[@]})) || mapfile -t selected < <(image_names)

web_build_args() {
  local public_url api_url auth data origin
  public_url="$(env_value "$ENV_FILE" PUBLIC_URL)"; public_url="${public_url:-http://localhost:8080}"
  api_url="$(env_value "$ENV_FILE" NEXT_PUBLIC_API_URL)"; api_url="${api_url:-${public_url}/api/v1}"
  auth="$(env_value "$ENV_FILE" NEXT_PUBLIC_AUTH_PROVIDER)"; auth="${auth:-api}"
  data="$(env_value "$ENV_FILE" NEXT_PUBLIC_DATA_SOURCE)"; data="${data:-api}"
  origin="$(env_value "$ENV_FILE" KNOWLEDGE_API_ORIGIN)"; origin="${origin:-http://api:4000/api/v1}"
  printf '%s\n' \
    --build-arg "NEXT_PUBLIC_API_URL=${api_url}" \
    --build-arg "NEXT_PUBLIC_SITE_URL=${public_url}" \
    --build-arg "NEXT_PUBLIC_AUTH_PROVIDER=${auth}" \
    --build-arg "NEXT_PUBLIC_DATA_SOURCE=${data}" \
    --build-arg "KNOWLEDGE_API_ORIGIN=${origin}"
}

for name in "${selected[@]}"; do
  spec=""
  for i in "${IMAGES[@]}"; do [[ "${i%%|*}" == "$name" ]] && spec="$i"; done
  [[ -n "$spec" ]] || die "unknown image '$name' (known: $(image_names | tr '\n' ' '))"
  IFS='|' read -r _ dockerfile target <<<"$spec"
  [[ -f "$dockerfile" ]] || die "missing $dockerfile"

  ref="$(image_ref "$name")"
  args=(buildx build --file "$dockerfile" --tag "$ref"
    --label "org.opencontainers.image.title=wavenexa-${name}"
    --label "org.opencontainers.image.version=${IMAGE_TAG}"
    --label "org.opencontainers.image.revision=${REVISION}"
    --label "org.opencontainers.image.created=${CREATED}"
    --label "org.opencontainers.image.source=${SOURCE_URL}"
    --label "org.opencontainers.image.vendor=WaiveNexa AI"
    --build-arg "APP_VERSION=${IMAGE_TAG}")
  [[ "$target" != "-" ]] && args+=(--target "$target")
  if [[ "$name" == web ]]; then
    mapfile -t wargs < <(web_build_args)
    args+=("${wargs[@]}" --tag "${ref}-${TARGET_ENV}")
  fi
  [[ -n "${PLATFORMS:-}" ]] && args+=(--platform "$PLATFORMS")
  if [[ -n "${CACHE_REF:-}" ]]; then
    args+=(--cache-from "type=registry,ref=${CACHE_REF}:${name}")
    [[ "$PUSH" == 1 ]] && args+=(--cache-to "type=registry,ref=${CACHE_REF}:${name},mode=max")
  fi
  if [[ "$PUSH" == 1 ]]; then args+=(--push --sbom=true --provenance=mode=max)
  else args+=(--load); fi

  step "Build ${ref} (${dockerfile}, target ${target/#-/final})"
  docker "${args[@]}" .
done
