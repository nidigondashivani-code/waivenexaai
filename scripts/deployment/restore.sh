#!/usr/bin/env bash
# Restores a backup. DESTRUCTIVE: replaces the current data of the target.
#
# Usage: bash scripts/deployment/restore.sh <compose|kubernetes> <environment> <target> <backup-id|latest>
#   target: postgres | redis | files | knowledge | models | config | logs
# Asks for confirmation unless CONFIRM=yes. Stop writers first for a consistent restore
# (compose: `compose.sh <env> stop api api-voice worker ai-worker`; k8s: scale those Deployments to 0).
# Kubernetes: builds a one-off Job from the suspended CronJob restore-template (read-write data volumes),
#             setting RESTORE_TARGET / RESTORE_BACKUP_ID (its args expand them: restore $(RESTORE_TARGET) $(RESTORE_BACKUP_ID)).
# Env: KUBE_CONTEXT, NAMESPACE, RESTORE_TIMEOUT (default 3600s), CONFIRM
source "$(dirname "${BASH_SOURCE[0]}")/../ci/common.sh"
[[ $# -eq 4 ]] || die "usage: $0 <compose|kubernetes> <environment> <target> <backup-id|latest>"
mode="$1" env="$2" target="$3" id="$4"
valid_env "$env"
case "$target" in postgres|redis|files|knowledge|models|config|logs) ;; *) die "unknown target '$target'";; esac

if [[ "${CONFIRM:-}" != yes ]]; then
  read -r -p "Restore ${target} backup '${id}' into ${env}? This overwrites current data. Type the environment name to continue: " answer
  [[ "$answer" == "$env" ]] || die "aborted"
fi

case "$mode" in
  compose)
    exec bash "${REPO_ROOT}/scripts/deployment/compose.sh" "$env" run --rm --no-deps backup restore "$target" "$id" ;;
  kubernetes|k8s)
    require_cmd kubectl; require_cmd node
    ns="${NAMESPACE:-wavenexa-${env}}"
    kc=(kubectl); [[ -n "${KUBE_CONTEXT:-}" ]] && kc+=(--context "$KUBE_CONTEXT")
    job="restore-${target}-$(date -u +%Y%m%d%H%M%S)"
    step "Create job/${job} from cronjob/restore-template"
    "${kc[@]}" -n "$ns" get cronjob restore-template -o json | node -e '
      const [job, target, id] = process.argv.slice(1);
      const cj = JSON.parse(require("fs").readFileSync(0, "utf8"));
      const tpl = cj.spec.jobTemplate;
      const labels = { ...(tpl.metadata?.labels || {}), "wavenexa.ai/operation": "restore" };
      const c = tpl.spec.template.spec.containers[0];
      c.env = [...(c.env || []).filter(e => !["RESTORE_TARGET", "RESTORE_BACKUP_ID"].includes(e.name)),
        { name: "RESTORE_TARGET", value: target }, { name: "RESTORE_BACKUP_ID", value: id }];
      c.args = ["restore", target, id];
      tpl.spec.backoffLimit = 0;
      process.stdout.write(JSON.stringify({ apiVersion: "batch/v1", kind: "Job",
        metadata: { name: job, labels }, spec: tpl.spec }));
    ' "$job" "$target" "$id" | "${kc[@]}" -n "$ns" create -f -
    "${kc[@]}" -n "$ns" wait --for=condition=complete "job/${job}" --timeout="${RESTORE_TIMEOUT:-3600s}" \
      || { "${kc[@]}" -n "$ns" logs "job/${job}" --tail=200 || true; die "restore job ${job} failed"; }
    "${kc[@]}" -n "$ns" logs "job/${job}" --tail=20 || true ;;
  *) die "unknown mode '$mode' (compose|kubernetes)" ;;
esac
