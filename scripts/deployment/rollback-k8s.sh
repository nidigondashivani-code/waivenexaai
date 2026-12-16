#!/usr/bin/env bash
# Rolls back the application Deployments of one environment.
#
# Usage: bash scripts/deployment/rollback-k8s.sh <environment> [revisions-file]
#   With a revisions file (written by deploy-k8s.sh: "<deployment> <revision>" per line) each Deployment
#   returns exactly to the revision it had before that deploy; unchanged Deployments are left alone.
#   Without one, every wavenexa Deployment goes back one revision (`kubectl rollout undo`).
# Database migrations are forward-only and are NOT reverted: restore a backup if a migration must be undone
# (docs/deployment-guide/backup-and-recovery.md).
# Env: KUBE_CONTEXT, NAMESPACE, ROLLOUT_TIMEOUT (default 600s)
source "$(dirname "${BASH_SOURCE[0]}")/../ci/common.sh"
require_cmd kubectl
[[ $# -ge 1 ]] || die "usage: $0 <environment> [revisions-file]"
env="$1"; valid_env "$env"
state="${2:-}"
ns="${NAMESPACE:-wavenexa-${env}}"
kc=(kubectl)
[[ -n "${KUBE_CONTEXT:-}" ]] && kc+=(--context "$KUBE_CONTEXT")
ROLLOUT_TIMEOUT="${ROLLOUT_TIMEOUT:-600s}"
failures=0

step "Roll back ${ns}"
mapfile -t deployments < <("${kc[@]}" -n "$ns" get deployments -l app.kubernetes.io/part-of=wavenexa -o jsonpath='{range .items[*]}{.metadata.name}{"\n"}{end}')
for d in "${deployments[@]}"; do
  current="$("${kc[@]}" -n "$ns" get deployment "$d" -o jsonpath='{.metadata.annotations.deployment\.kubernetes\.io/revision}')"
  args=()
  if [[ -n "$state" ]]; then
    [[ -f "$state" ]] || die "revisions file not found: $state"
    previous="$(awk -v n="$d" '$1 == n { print $2 }' "$state")"
    if [[ -z "$previous" ]]; then log "$d: new in this deploy, scaling to 0"; "${kc[@]}" -n "$ns" scale deployment "$d" --replicas=0 || failures=$((failures + 1)); continue; fi
    if [[ "$previous" == "$current" ]]; then log "$d: unchanged (revision $current)"; continue; fi
    args=(--to-revision="$previous")
  fi
  log "$d: revision ${current} -> ${args[*]:-previous}"
  "${kc[@]}" -n "$ns" rollout undo deployment "$d" "${args[@]}" || { failures=$((failures + 1)); continue; }
  "${kc[@]}" -n "$ns" rollout status deployment "$d" --timeout="$ROLLOUT_TIMEOUT" || failures=$((failures + 1))
done

((failures == 0)) || die "rollback finished with ${failures} error(s)"
log "rollback of ${env} complete"
