# WaiveNexa AI on Kubernetes

These manifests are plain Kustomize, built with `kubectl kustomize` / `kubectl apply -k`. No Helm is required, and every directory is independently buildable. The full architecture and operations guide is in `docs/deployment-guide/`.

```
kubernetes/
├── base/                       environment-neutral platform (never applied directly)
│   ├── namespace/              Namespace with the restricted Pod Security Standard
│   ├── security/               default-deny NetworkPolicies + per-flow allows, ResourceQuota, LimitRange
│   ├── data/                   postgres (pgvector) and redis StatefulSets
│   ├── app/                    gateway, web, api, api-voice, worker (api-runtime = shared backend template), storage PVC
│   ├── ai/                     ai-gateway, ollama-qwen, model-store PVC, knowledge-ingestion, ai-worker
│   ├── ops/                    devops-service (+RBAC), health-monitor, postgres/redis exporters
│   ├── jobs/                   db-migrate, model-pull, backup-<target> CronJobs, restore-template, backups PVC
│   ├── autoscaling/            HPAs (CPU + memory) and PodDisruptionBudgets
│   └── ingress/                Ingress → gateway
├── components/                 opt-in features (kustomize Components)
│   ├── keda/                   request-rate + queue-depth autoscaling (replaces 5 HPAs)
│   ├── external-secrets/       Secrets from AWS SM / Azure KV / GCP SM / Vault
│   ├── managed-data/           managed PostgreSQL/Redis instead of in-cluster StatefulSets
│   ├── ai-node-pool/           AI tier on a dedicated, tainted node pool
│   ├── gpu/                    NVIDIA GPUs for model servers
│   ├── llm-model/              pattern for an additional LLM (ollama-llama + ai-gateway-llama)
│   ├── ai-service-template/    hardened template for future AI services (see its README)
│   └── cloud/{aws,azure,gcp,digitalocean}/   ingress class and load-balancer annotations
├── overlays/{development,testing,staging,production}/   namespace wavenexa-<env>, config, secrets, scale
└── observability/              per-cluster Prometheus, Alertmanager, Loki, Alloy, Grafana, exporters
```

## Install

```bash
# 1. Cluster prerequisites: an ingress controller, a default StorageClass (plus an RWX class for the
#    storage/model-store claims outside development), metrics-server; for staging/production also
#    the External Secrets Operator (with ClusterSecretStore wavenexa-secret-store), KEDA and cert-manager.

# 2. Observability, once per cluster (needs observability/grafana.env: GRAFANA_ADMIN_PASSWORD=...)
kubectl apply -k infrastructure/kubernetes/observability

# 3. An environment: secrets first (development/testing), then the deploy script
scripts/deployment/generate-secrets.sh development   # writes overlays/development/*.env (gitignored)
scripts/deployment/deploy-k8s.sh development         # pins images, runs db-migrate, rolls out, health-checks
```

The deploy script deletes and re-applies the `db-migrate` Job, waits for it to finish, and only then rolls out the backend. Run `model-pull` the same way after changing `OLLAMA_MODEL`.

## Conventions other tooling relies on

| Item | Value |
|---|---|
| Namespaces | `wavenexa-<env>` (all tiers of one environment), `wavenexa-observability` (shared) |
| Labels | `app.kubernetes.io/name`, `app.kubernetes.io/part-of: wavenexa`, `app.kubernetes.io/component`, `wavenexa.ai/tier` (edge/app/ai/data/ops), `wavenexa.ai/environment` (on every resource and pod template) |
| Capability labels used by NetworkPolicies | `wavenexa.ai/db-client`, `redis-client`, `ai-client`, `internet-egress`, `kube-api-client`, `model-server` |
| Images | `wavenexa/<name>`, rewritten by `images:` (deploy script → `${IMAGE_REGISTRY}/wavenexa-<name>:<tag>`) |
| ConfigMaps | `wavenexa-config` (API env), `gateway-config` / `ai-gateway-config` (`NGX_*`), `devops-config`, `backup-config` |
| Secrets | `wavenexa-secrets`, `postgres-credentials`, `redis-credentials`, `devops-secrets`, `backup-secrets` (development/testing: `overlays/<env>/{secrets,postgres,redis,devops,backup}.env`; staging/production: External Secrets `wavenexa-<env>-{app,postgres,redis,devops,backup}`) |
| Gateway upstreams | FQDNs (`<svc>.wavenexa-<env>.svc.cluster.local`), because nginx's runtime resolver ignores search domains |
| Backups | CronJobs `backup-<target>` (postgres, knowledge, redis, files, config, models [suspended]; logs in observability), args `[run, <target>]`; `restore-template` (suspended) with env `RESTORE_TARGET`, `RESTORE_BACKUP_ID` |
| Probes | gateway/ai-gateway `/livez` `/readyz`; api roles `/api/v1/health` (live) `/api/v1/health/db` (ready); web `/robots.txt`; ingestion TCP 4101; ollama `/` and `/api/tags`; devops-service and health-monitor `/livez` `/readyz` |

## Validate offline

```bash
for e in development testing staging production; do kubectl kustomize infrastructure/kubernetes/overlays/$e >/dev/null; done
kubectl kustomize infrastructure/kubernetes/observability >/dev/null
```

Development and testing need their local secret files, and observability needs `grafana.env`, before they build. CI can create these with `scripts/deployment/generate-secrets.sh`.
