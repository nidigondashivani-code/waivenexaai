# Scaling

Every stateless service scales horizontally and independently. State lives in PostgreSQL, Redis and
volumes. Workers coordinate through row locks, so extra replicas never process the same job twice.

## Signals per service

| Service | CPU | Memory | Request rate | Queue size | Notes |
|---|---|---|---|---|---|
| web | ✔ | ✔ | ✔ (route `web`) | – | |
| gateway | ✔ | ✔ | – | – | Per-IP rate limits apply per replica |
| api | ✔ | ✔ | ✔ (routes `api`, `auth`, `whatsapp`) | – | |
| api-voice | ✔ | ✔ | ✔ (routes `voice`, `ai`) | – | Long-lived streams; scale on requests, not only CPU |
| worker | ✔ | ✔ | – | ✔ `wavenexa_queue_depth{queue="webhook_delivery"}` | |
| ai-worker | ✔ | ✔ | – | ✔ `wavenexa_queue_depth{queue="knowledge_index"}` | |
| knowledge-ingestion | ✔ | ✔ | – | – | 4 concurrent jobs per replica (returns 503 when full) |
| ai-gateway | ✔ | ✔ | – | – | |
| ollama-qwen | ✔ | ✔ | ✔ model calls (`wavenexa:ai_gateway_requests:rate1m{route="inference"}`) | – | Needs RWX model store; GPU nodes recommended |
| postgres / redis | vertical | vertical | – | – | Production: managed services with read replicas / clustering |

## Kubernetes

Two mechanisms are provided. Use one per workload.

1. **HorizontalPodAutoscaler** (`base/autoscaling`, always available): `autoscaling/v2` on CPU and memory
   utilization. Each overlay sets min/max replicas per environment.
2. **KEDA** (`components/keda`, recommended for production): `ScaledObject`s that combine CPU, memory,
   **request rate** (Prometheus recording rules derived from gateway logs) and **queue depth**
   (postgres-exporter). KEDA manages the HPA itself, so the component removes the plain HPAs.

```mermaid
flowchart LR
    GWL[gateway access logs] --> LR[Loki ruler] --> PR[(Prometheus)]
    PGE[postgres-exporter<br/>queue depth] --> PR
    MS[metrics-server<br/>CPU · memory] --> KEDA
    PR --> KEDA[KEDA ScaledObject]
    KEDA --> HPA[HPA] --> DEP[Deployment replicas]
    DEP -->|pending pods| CA[Cluster Autoscaler / Karpenter] --> NODES[new nodes]
```

Scale-up is fast (stabilization 0–60 s). Scale-down is slow (5 min stabilization, at most 50% per
minute), to avoid flapping. PodDisruptionBudgets and `topologySpreadConstraints` keep replicas spread
across nodes and zones during scaling and node maintenance. Pair this with the cloud's cluster
autoscaler (or Karpenter) so new pods get nodes. Put the AI tier on its own node pool
(`components/ai-node-pool`) and, for GPUs, `components/gpu`.

Manual scaling, for incidents or load tests:

```bash
kubectl -n wavenexa-production scale deployment/api-voice --replicas=8      # HPA/KEDA bounds still apply
curl -X POST -H "Authorization: Bearer $T" -d '{"replicas":8}' $URL/api/v1/devops/deployments/api-voice/scale
```

## Docker Compose

One host, manual or scripted:

```bash
bash scripts/deployment/compose.sh production up -d --scale api=4 --scale api-voice=4 --scale ai-worker=2
```

Defaults come from `*_REPLICAS` in the env file. The gateway picks up new replicas within 10 s. For
automatic, multi-host scaling, move to Kubernetes: the same images and configuration apply.

## Scaling the model tier

- **More throughput per replica**: GPU (`compose.gpu.yaml` / `components/gpu`), `OLLAMA_NUM_PARALLEL`.
- **More replicas**: they share the `model-store` volume, which must be ReadWriteMany on Kubernetes
  (EFS, Azure Files, Filestore, NFS). `model-pull` fills it once.
- **More models**: add an `ollama-<model>` deployment with `components/llm-model`, plus an ai-gateway
  route (`/llm/<model>/`).
- Keep `OLLAMA_KEEP_ALIVE` high enough that replicas don't reload the model between requests. Cold
  loads take minutes on CPU.
