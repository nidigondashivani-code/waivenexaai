# Kubernetes

Plain Kustomize (`kubectl apply -k`), with no Helm required. The directory layout and its conventions
are in [`infrastructure/kubernetes/README.md`](../../infrastructure/kubernetes/README.md).

## Architecture

```mermaid
flowchart TB
    subgraph cluster[Kubernetes cluster]
      ING[Ingress controller<br/>TLS via cert-manager / cloud certs]
      subgraph ns[namespace wavenexa-&lt;env&gt; · PSS restricted · default-deny]
        GW[gateway Deployment + HPA/KEDA]
        WEB[web] --- API[api] --- VOICE[api-voice]
        WK[worker] --- AIW[ai-worker]
        KI[knowledge-ingestion]
        AIGW[ai-gateway] --> OQ[ollama-qwen]
        PG[(postgres StatefulSet)] --- RD[(redis StatefulSet)]
        OPS[devops-service · health-monitor · exporters]
        JOBS[db-migrate · model-pull · backup-* CronJobs · restore-template]
      end
      subgraph obs[namespace wavenexa-observability · per cluster]
        PROM[Prometheus] --- AM[Alertmanager]
        LOKI[Loki] --- ALLOY[Alloy DaemonSet]
        GRAF[Grafana] --- NE[node-exporter] --- KSM[kube-state-metrics] --- BB[blackbox]
      end
    end
    ING --> GW
    GW --> WEB & API & VOICE & OPS
```

| Kubernetes object | Used for |
|---|---|
| Namespace | `wavenexa-<env>` per environment, `wavenexa-observability` per cluster; Pod Security labels |
| Deployment / ReplicaSet | gateway, web, api, api-voice, worker, ai-worker, knowledge-ingestion, ai-gateway, ollama-qwen, devops-service, health-monitor, exporters |
| StatefulSet | postgres, redis (removed by `components/managed-data`) |
| Service | ClusterIP per workload |
| Ingress | one Ingress → gateway; class and annotations per overlay / cloud component |
| HorizontalPodAutoscaler | CPU + memory (`base/autoscaling`); KEDA ScaledObjects for request rate + queue depth |
| PersistentVolumeClaim | `storage` (uploads, voice; RWX), `model-store` (RWX), `backups`, StatefulSet volume claims |
| ConfigMap | `wavenexa-config`, `gateway-config`, `ai-gateway-config`, `devops-config`, `backup-config` (generated, hash-suffixed → automatic rollouts) |
| Secret | `wavenexa-secrets`, `postgres-credentials`, `redis-credentials`, `devops-secrets`, `backup-secrets` (secretGenerator or ExternalSecret) |
| Job | `db-migrate`, `model-pull` |
| CronJob | `backup-<target>`; `restore-template` (suspended) |
| NetworkPolicy | default deny + capability-label allows (`db-client`, `redis-client`, `ai-client`, `internet-egress`, `kube-api-client`, `model-server`) |
| ServiceAccount / Role / ClusterRole | one SA per workload, token automount off; devops-service RBAC |
| PodDisruptionBudget, ResourceQuota, LimitRange | availability during maintenance; tenant-safe resource use |

Each service is independently deployable: it lives in its own directory with a kustomization, and
`kubectl apply -k` on an overlay updates only what changed.

## Overlays and components

| Overlay | Secrets | Autoscaling | Extras |
|---|---|---|---|
| development | `secretGenerator` (`overlays/development/*.env`) | HPA, min 1 | small resources |
| testing | `secretGenerator` | HPA, min 1 | small model (`qwen2.5:0.5b`) |
| staging | `components/external-secrets` | `components/keda` | 2 replicas minimum |
| production | `components/external-secrets` | `components/keda` | `ai-node-pool`, PDB `minAvailable: 50%`, larger resources; optional `managed-data`, `gpu`, `llm-model`, `cloud/<provider>` |

Optional components are enabled by uncommenting one line in the overlay's `kustomization.yaml`.

## Deployment flow

```mermaid
sequenceDiagram
    participant CI as CI/CD (deploy-k8s.sh)
    participant K as Kubernetes API
    participant J as db-migrate Job
    participant D as Deployments
    CI->>CI: render overlay + images (registry/wavenexa-<name>:<tag>, web <tag>-<env>)
    CI->>K: record current revisions (.deploy-state)
    CI->>K: apply config, RBAC, storage, services, policies
    CI->>K: delete + apply db-migrate
    K->>J: run prisma migrate deploy
    J-->>CI: complete (failure → abort, nothing rolled out)
    CI->>K: server-side apply workloads
    K->>D: rolling update (maxUnavailable 0, readiness gates)
    CI->>K: rollout status (timeout)
    CI->>CI: health-check.sh (gateway, API, DB, cluster health)
    alt failure
      CI->>K: rollout undo to recorded revisions
    end
```

```bash
kubectl apply -k infrastructure/kubernetes/observability           # once per cluster
bash scripts/deployment/deploy-k8s.sh production v1.4.0            # DRY_RUN=1 for a server-side dry run
bash scripts/deployment/rollback-k8s.sh production
```

## Cluster prerequisites

- An ingress controller (ingress-nginx, or the cloud controller via `components/cloud/*`); cert-manager
  for TLS.
- A default StorageClass, plus a ReadWriteMany class for `storage` and `model-store` outside development.
- metrics-server (HPA). For staging/production: KEDA, the External Secrets Operator with a
  `ClusterSecretStore` named `wavenexa-secret-store`, and a cluster autoscaler or Karpenter.
- Optional: the NVIDIA device plugin / GPU operator (`components/gpu`), and a node pool labelled and
  tainted `wavenexa.ai/pool=ai` (`components/ai-node-pool`).

## Health checks

| Workload | Liveness | Readiness | Startup |
|---|---|---|---|
| gateway, ai-gateway | `/livez` | `/readyz` | – |
| api, api-voice, worker, ai-worker | `/api/v1/health` (process up) | `/api/v1/health/db` (database reachable) | `/api/v1/health` |
| web | `/robots.txt` | `/robots.txt` | yes |
| knowledge-ingestion | TCP 4101 | TCP 4101 | – |
| ollama-qwen | `/` | `/api/tags` | long (model load) |
| devops-service, health-monitor | `/livez` | `/readyz` | – |
| postgres / redis | `pg_isready` / `redis-cli ping` | same | – |

Liveness never depends on downstream services. A database outage takes API pods out of load balancing
(readiness) without restarting them. health-monitor and blackbox probes feed `ServiceDown` and
`EndpointProbeFailing` alerts, and `GET /api/v1/devops/cluster/health` aggregates everything.
