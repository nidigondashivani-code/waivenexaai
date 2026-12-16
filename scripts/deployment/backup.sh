#!/usr/bin/env bash
# Runs a backup now, outside the schedule.
#
# Usage: bash scripts/deployment/backup.sh <compose|kubernetes> <environment> <target>
#   target: postgres | redis | files | knowledge | models | config | logs | all
# Compose:    runs `backup run <target>` in a one-off container of the backup service.
# Kubernetes: creates a Job from the CronJob backup-<target> (or every backup-* CronJob for "all") and waits.
# Env: KUBE_CONTEXT, NAMESPACE, BACKUP_TIMEOUT (default 3600s)
source "$(dirname "${BASH_SOURCE[0]}")/../ci/common.sh"
[[ $# -eq 3 ]] || die "usage: $0 <compose|kubernetes> <environment> <target>"
mode="$1" env="$2" target="$3"
valid_env "$env"
case "$target" in postgres|redis|files|knowledge|models|config|logs|all) ;; *) die "unknown target '$target'";; esac

case "$mode" in
  compose)
    exec bash "${REPO_ROOT}/scripts/deployment/compose.sh" "$env" run --rm --no-deps backup run "$target" ;;
  kubernetes|k8s)
    require_cmd kubectl
    ns="${NAMESPACE:-wavenexa-${env}}"
    kc=(kubectl); [[ -n "${KUBE_CONTEXT:-}" ]] && kc+=(--context "$KUBE_CONTEXT")
    if [[ "$target" == all ]]; then
      mapfile -t cronjobs < <("${kc[@]}" -n "$ns" get cronjobs -l app.kubernetes.io/name=backup -o name)
    else
      cronjobs=("cronjob/backup-${target}")
    fi
    ((${#cronjobs[@]})) || die "no backup CronJobs found in ${ns}"
    stamp="$(date -u +%Y%m%d%H%M%S)"
    for cj in "${cronjobs[@]}"; do
      job="${cj#cronjob/}-manual-${stamp}"
      step "Create job/${job} from ${cj}"
      "${kc[@]}" -n "$ns" create job "$job" --from="$cj"
      "${kc[@]}" -n "$ns" wait --for=condition=complete "job/${job}" --timeout="${BACKUP_TIMEOUT:-3600s}" \
        || { "${kc[@]}" -n "$ns" logs "job/${job}" --tail=100 || true; die "backup job ${job} failed"; }
    done ;;
  *) die "unknown mode '$mode' (compose|kubernetes)" ;;
esac
