#!/usr/bin/env bash
# Stage: Lint. Static checks for code and infrastructure:
#   TypeScript type checks, Compose files per environment, Kubernetes overlays, Dockerfiles, shell scripts.
# Optional tools (hadolint, shellcheck) run when installed, or through Docker when a daemon is available.
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"
failures=0
check() { local name="$1"; shift; log "lint: $name"; if ! "$@"; then warn "lint failed: $name"; failures=$((failures + 1)); fi; }

step "TypeScript"
check "web typecheck" npm run typecheck:web
check "api typecheck" npm run typecheck -w @wavenexa/api
if [[ -f backend/existing-services/devops-service/tsconfig.json ]]; then
  check "devops-service typecheck" npx --no-install tsc -p backend/existing-services/devops-service/tsconfig.json --noEmit
fi

step "Docker Compose"
if has_cmd docker && docker compose version >/dev/null 2>&1; then
  for env in "${ENVIRONMENTS[@]}"; do
    file="${COMPOSE_DIR}/env/${env}.env"
    [[ -f "$file" ]] || { warn "missing $file"; failures=$((failures + 1)); continue; }
    args=(--project-name "wavenexa-${env}" --env-file "$file" -f "${COMPOSE_DIR}/compose.yaml")
    if [[ "$env" == staging || "$env" == production ]] && [[ -f "${COMPOSE_DIR}/compose.tls.yaml" ]]; then
      args+=(-f "${COMPOSE_DIR}/compose.tls.yaml")
    fi
    check "compose config ($env)" docker compose "${args[@]}" config -q
  done
  [[ -f "${COMPOSE_DIR}/compose.gpu.yaml" ]] && check "compose config (gpu)" \
    docker compose --env-file "${COMPOSE_DIR}/env/development.env" \
    -f "${COMPOSE_DIR}/compose.yaml" -f "${COMPOSE_DIR}/compose.gpu.yaml" config -q
else
  warn "docker compose not available: skipping compose validation"
fi

step "Kubernetes manifests"
if has_cmd kubectl; then
  for dir in "${K8S_DIR}"/overlays/*/ "${K8S_DIR}/observability/"; do
    [[ -f "${dir}kustomization.yaml" ]] || continue
    check "kustomize ${dir}" bash -c "kubectl kustomize '${dir}' >/dev/null"
  done
  if has_cmd kubeconform; then
    for dir in "${K8S_DIR}"/overlays/*/; do
      check "kubeconform ${dir}" bash -c "kubectl kustomize '${dir}' | kubeconform -strict -ignore-missing-schemas -summary -"
    done
  fi
else
  warn "kubectl not available: skipping Kubernetes validation"
fi

step "Dockerfiles"
mapfile -t dockerfiles < <(ls "${DOCKER_DIR}"/*.Dockerfile 2>/dev/null)
if has_cmd hadolint; then
  for f in "${dockerfiles[@]}"; do check "hadolint $f" hadolint --failure-threshold error "$f"; done
elif docker_available; then
  for f in "${dockerfiles[@]}"; do check "hadolint $f" bash -c "docker run --rm -i hadolint/hadolint hadolint --failure-threshold error - < '$f'"; done
else
  warn "hadolint not available: skipping Dockerfile lint"
fi

step "Shell scripts"
mapfile -t scripts < <(git ls-files --cached --others --exclude-standard -- '*.sh' 2>/dev/null || find scripts infrastructure -name '*.sh')
for s in "${scripts[@]}"; do check "bash -n $s" bash -n "$s"; done
if has_cmd shellcheck; then
  check "shellcheck" shellcheck -S warning "${scripts[@]}"
else
  warn "shellcheck not available: syntax check only"
fi

((failures == 0)) || die "lint: ${failures} check(s) failed"
log "lint: all checks passed"
