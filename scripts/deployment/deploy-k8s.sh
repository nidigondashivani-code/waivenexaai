#!/usr/bin/env bash
# Deploys one environment to Kubernetes:
#   render overlay with pinned images -> prerequisites -> db migration Job -> workloads ->
#   rollout status -> health check -> automatic rollback on any failure.
#
# Usage: bash scripts/deployment/deploy-k8s.sh <environment> <image-tag>
# Env:
#   IMAGE_REGISTRY     registry/namespace holding wavenexa-<name> images (required unless "wavenexa")
#   KUBE_CONTEXT       kubectl context (default: current)
#   NAMESPACE          default wavenexa-<environment>
#   ROLLOUT_TIMEOUT    per workload (default 600s); MIGRATE_TIMEOUT (default 900s)
#   HEALTH_URL         gateway URL to probe; when empty the script port-forwards svc/gateway
#   AUTO_ROLLBACK      1 (default) = roll back on failure (CI systems set 0 and run their own Rollback stage)
#   SKIP_HEALTH_CHECK  1 = stop after the rollouts (CI systems run health-check.sh as a separate stage)
#   DRY_RUN=1          render and validate against the API server only (server-side dry run)
source "$(dirname "${BASH_SOURCE[0]}")/../ci/common.sh"
require_cmd kubectl
require_cmd node
[[ $# -ge 2 ]] || die "usage: $0 <environment> <image-tag>"
env="$1"; IMAGE_TAG="$2"; export IMAGE_TAG
valid_env "$env"

overlay="${K8S_DIR}/overlays/${env}"
[[ -f "${overlay}/kustomization.yaml" ]] || die "missing overlay ${overlay}"
ns="${NAMESPACE:-wavenexa-${env}}"
kc=(kubectl)
[[ -n "${KUBE_CONTEXT:-}" ]] && kc+=(--context "$KUBE_CONTEXT")
ROLLOUT_TIMEOUT="${ROLLOUT_TIMEOUT:-600s}"
MIGRATE_TIMEOUT="${MIGRATE_TIMEOUT:-900}"
STATE_DIR="${STATE_DIR:-${REPO_ROOT}/.deploy-state}"
dry=()
[[ "${DRY_RUN:-0}" == 1 ]] && dry=(--dry-run=server)

work="$(mktemp -d "${K8S_DIR}/.deploy-${env}-XXXXXX")"
pf_pid=""
cleanup() { [[ -n "$pf_pid" ]] && kill "$pf_pid" 2>/dev/null; rm -rf "$work"; }
trap cleanup EXIT

# ── 1. Render the overlay with every image pinned to this release ───────────────────────────
step "Render ${overlay} (tag ${IMAGE_TAG})"
{
  echo "apiVersion: kustomize.config.k8s.io/v1beta1"
  echo "kind: Kustomization"
  echo "resources:"
  echo "  - ../overlays/${env}"
  echo "images:"
  while read -r name; do
    tag="$IMAGE_TAG"; [[ "$name" == web ]] && tag="${IMAGE_TAG}-${env}"
    printf '  - name: wavenexa/%s\n    newName: %s/wavenexa-%s\n    newTag: "%s"\n' "$name" "$IMAGE_REGISTRY" "$name" "$tag"
  done < <(image_names)
} > "${work}/kustomization.yaml"
"${kc[@]}" kustomize "$work" > "${work}/all.yaml"

# Split into: prerequisites (config, RBAC, storage, services, policies), the migration Job, and workloads.
node - "${work}/all.yaml" "$work" <<'JS'
const fs = require('fs');
const [file, out] = process.argv.slice(2);
const docs = fs.readFileSync(file, 'utf8').split(/^---\s*$/m).map(d => d.trim()).filter(Boolean);
const workload = new Set(['Deployment', 'StatefulSet', 'DaemonSet', 'Job', 'CronJob', 'HorizontalPodAutoscaler', 'ScaledObject', 'ScaledJob', 'PodDisruptionBudget']);
const parts = { pre: [], migrate: [], jobs: [], workloads: [] };
for (const d of docs) {
  const kind = (d.match(/^kind:\s*(\S+)/m) || [])[1];
  const isMigrate = kind === 'Job' && /app\.kubernetes\.io\/name:\s*["']?migrate["']?\s*$/m.test(d);
  if (isMigrate) parts.migrate.push(d);
  else if (kind === 'Job') parts.jobs.push(d);
  else if (workload.has(kind)) parts.workloads.push(d);
  else parts.pre.push(d);
}
for (const [k, v] of Object.entries(parts)) fs.writeFileSync(`${out}/${k}.yaml`, v.map(d => `---\n${d}\n`).join(''));
console.error(`rendered: ${parts.pre.length} prerequisites, ${parts.migrate.length} migration job, ${parts.jobs.length} jobs, ${parts.workloads.length} workloads`);
JS

# ── 2. Remember current revisions so rollback undoes only what this deploy changed ──────────
mkdir -p "$STATE_DIR"
state="${STATE_DIR}/${env}.revisions"
if "${kc[@]}" get namespace "$ns" >/dev/null 2>&1; then
  "${kc[@]}" -n "$ns" get deployments -l app.kubernetes.io/part-of=wavenexa \
    -o jsonpath='{range .items[*]}{.metadata.name}{" "}{.metadata.annotations.deployment\.kubernetes\.io/revision}{"\n"}{end}' > "$state"
else
  : > "$state"
fi
log "saved current revisions to ${state}"

failed() {
  warn "deployment of ${env}@${IMAGE_TAG} failed: $1"
  if [[ "${AUTO_ROLLBACK:-1}" == 1 && "${DRY_RUN:-0}" != 1 ]]; then
    bash "${REPO_ROOT}/scripts/deployment/rollback-k8s.sh" "$env" "$state" || warn "rollback reported errors"
  fi
  exit 1
}

apply() { [[ -s "$1" ]] || return 0; "${kc[@]}" apply --server-side --force-conflicts --field-manager=wavenexa-deploy "${dry[@]}" -f "$1"; }

# ── 3. Prerequisites ─────────────────────────────────────────────────────────────────────────
step "Apply prerequisites"
apply "${work}/pre.yaml" || failed "prerequisites"

# ── 4. Database migration (must succeed before new code starts) ─────────────────────────────
if [[ -s "${work}/migrate.yaml" ]]; then
  step "Run database migrations"
  if [[ "${DRY_RUN:-0}" == 1 ]]; then
    apply "${work}/migrate.yaml" || failed "migration job (dry run)"
  else
    "${kc[@]}" -n "$ns" delete job -l app.kubernetes.io/name=migrate --ignore-not-found --wait=true
    apply "${work}/migrate.yaml" || failed "migration job"
    deadline=$((SECONDS + MIGRATE_TIMEOUT))
    while :; do
      status="$("${kc[@]}" -n "$ns" get job -l app.kubernetes.io/name=migrate \
        -o jsonpath='{.items[0].status.succeeded}/{.items[0].status.conditions[?(@.type=="Failed")].status}')"
      [[ "${status%%/*}" =~ ^[1-9] ]] && { log "migrations applied"; break; }
      if [[ "${status#*/}" == True ]]; then
        "${kc[@]}" -n "$ns" logs -l app.kubernetes.io/name=migrate --tail=100 || true
        failed "database migration failed (new code was NOT rolled out)"
      fi
      ((SECONDS < deadline)) || failed "database migration timed out after ${MIGRATE_TIMEOUT}s"
      sleep 5
    done
  fi
fi

# ── 5. Jobs (immutable: replaced when their spec changed) and workloads ─────────────────────
step "Apply workloads"
if [[ -s "${work}/jobs.yaml" ]]; then
  apply "${work}/jobs.yaml" || { [[ "${DRY_RUN:-0}" == 1 ]] || "${kc[@]}" replace --force -f "${work}/jobs.yaml"; } || failed "jobs"
fi
apply "${work}/workloads.yaml" || failed "workloads"
[[ "${DRY_RUN:-0}" == 1 ]] && { log "dry run complete"; exit 0; }

# ── 6. Rollout status ────────────────────────────────────────────────────────────────────────
step "Wait for rollouts (timeout ${ROLLOUT_TIMEOUT} each)"
mapfile -t workloads < <("${kc[@]}" -n "$ns" get deployments,statefulsets -l app.kubernetes.io/part-of=wavenexa -o name)
for w in "${workloads[@]}"; do
  "${kc[@]}" -n "$ns" rollout status "$w" --timeout="$ROLLOUT_TIMEOUT" || failed "rollout of $w"
done

# ── 7. Health check ──────────────────────────────────────────────────────────────────────────
if [[ "${SKIP_HEALTH_CHECK:-0}" == 1 ]]; then
  log "rollouts complete; health check left to the caller"
  printf '%s\n' "$IMAGE_TAG" > "${STATE_DIR}/${env}.tag"
  exit 0
fi
step "Health check"
url="${HEALTH_URL:-}"
if [[ -z "$url" ]]; then
  port="${HEALTH_LOCAL_PORT:-18080}"
  "${kc[@]}" -n "$ns" port-forward svc/gateway "${port}:8080" >/dev/null 2>&1 &
  pf_pid=$!
  sleep 3
  url="http://127.0.0.1:${port}"
fi
bash "${REPO_ROOT}/scripts/deployment/health-check.sh" "$url" || failed "health check"

mkdir -p "$STATE_DIR"; printf '%s\n' "$IMAGE_TAG" > "${STATE_DIR}/${env}.tag"
log "deployed ${env}@${IMAGE_TAG}"
