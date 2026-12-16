# Monitoring and logging

## Monitoring flow

```mermaid
flowchart LR
    subgraph Sources
      GW[gateway / ai-gateway<br/>JSON access logs]
      APP[api roles · web · workers<br/>JSON logs]
      NE[node-exporter<br/>CPU · RAM · disk]
      CA[cAdvisor / kubelet<br/>containers · pods]
      KSM[kube-state-metrics<br/>deployments · HPA · jobs]
      PGX[postgres-exporter<br/>+ queue depth]
      RX[redis-exporter]
      BB[blackbox<br/>endpoint probes]
      HM[health-monitor<br/>wavenexa_service_up]
    end
    GW --> ALLOY[Alloy] --> LOKI[Loki]
    APP --> ALLOY
    LOKI -->|ruler: log-derived metrics| PROM[Prometheus]
    LOKI -->|log alerts| AM[Alertmanager]
    NE & CA & KSM & PGX & RX & BB & HM --> PROM
    PROM -->|alert rules| AM
    PROM & LOKI & AM --> GRAF[Grafana]
    PROM & LOKI & AM --> OPS[devops-service API]
```

The applications have no metrics library. Every request crosses the gateway, which writes a structured
access log line (route, status, latency, organization, request id). The Loki ruler turns those lines
into Prometheus series every minute, so the API itself never needed instrumentation.

## What is measured

| Requirement | Metric / source | Where |
|---|---|---|
| CPU, RAM, disk (servers) | `node_*` → `wavenexa:node_{cpu,memory,filesystem}_utilisation:ratio` | node-exporter |
| Containers | `container_cpu_usage_seconds_total`, `container_memory_working_set_bytes` | cAdvisor (Compose), kubelet (Kubernetes) |
| Pods | `kube_pod_*`, `kube_deployment_*`, `kube_horizontalpodautoscaler_*` | kube-state-metrics |
| Response time | `wavenexa:gateway_request_duration_seconds:{p50,p95}_5m{route}` | Loki ruler (gateway logs) |
| API usage | `wavenexa:gateway_requests:rate1m{route,status}`, `wavenexa:organization_requests:rate5m{organizationId}` | Loki ruler |
| AI requests | `wavenexa:ai_requests:rate5m`, `wavenexa:gateway_requests:rate1m{route="ai"}` | Loki ruler |
| Model usage | `wavenexa:ai_gateway_requests:rate1m{route=inference\|embedding\|openai}`, latency p95, `…_response_bytes:rate5m` | Loki ruler (ai-gateway logs) |
| Voice calls | `wavenexa:voice_requests:rate5m` | Loki ruler |
| WhatsApp requests | `wavenexa:whatsapp_requests:rate5m` (`/api/v1/whatsapp/*`) | Loki ruler |
| Database | `pg_*`, `wavenexa:postgres_connections_utilisation:ratio` | postgres-exporter |
| Redis | `redis_*`, `wavenexa:redis_memory_utilisation:ratio` | redis-exporter |
| Queues | `wavenexa_queue_depth{queue="knowledge_index"\|"webhook_delivery"}` | postgres-exporter custom query |
| Service health | `wavenexa_service_up{service}`, `probe_success` | health-monitor, blackbox |
| Security | `wavenexa:auth_failures:rate5m`, DevOps audit denials | Loki ruler |

Rules live in `infrastructure/monitoring/prometheus/rules/` and `infrastructure/monitoring/loki/rules/fake/`.
Compose and Kubernetes share them.

## Dashboards

Grafana is provisioned from code (`infrastructure/monitoring/grafana/`). UI edits are disabled, so the
dashboards in git are the source of truth:

- **Platform overview**: health timeline, request rate, 5xx ratio, latency by route, top organizations,
  AI/voice/WhatsApp traffic, model calls and latency, queue depth, error-log volume.
- **Infrastructure**: node CPU/RAM/disk/network, CPU and memory per service, pods by phase,
  restarts, autoscaler vs max, PVC usage.
- **Database and cache**: PostgreSQL connections, TPS, cache hit ratio, size, deadlocks; Redis memory,
  ops/s, hit ratio, evictions.
- **Logs**: log volume by severity, plus a log browser filtered by environment, service, severity,
  organization id and free text.

## Alerting

| Group | Alerts |
|---|---|
| Availability | ServiceDown, EndpointProbeFailing, ScrapeTargetDown, PostgresDown, RedisDown, PodCrashLooping, DeploymentReplicasUnavailable, ErrorLogBurst |
| Performance | HighErrorRate (5xx > 5%), HighLatency (p95 > 2 s), AIHighLatency (p95 > 90 s), QueueBacklog |
| Capacity | NodeHighCPU, NodeLowMemory, NodeDiskFilling/Critical, PostgresConnectionsHigh, RedisMemoryHigh, AutoscalerAtMaximum, PersistentVolumeFilling |
| Security | AuthFailureSpike, DevOpsAccessDenied |
| Backup | BackupFailed, BackupJobFailed, BackupMissing (no success in 48 h) |

Alertmanager (`infrastructure/monitoring/alertmanager/alertmanager.yml`) groups alerts by alert,
environment and service. It routes `severity=critical` and `category=backup` to the `critical`
receiver and `category=security` to `security`, and suppresses warnings while a matching critical
alert fires. Add Slack, PagerDuty, email or webhook receivers with `*_file` credentials (examples in
the file). Firing alerts are also available at `GET /api/v1/devops/alerts`.

## Centralized logging

```mermaid
flowchart LR
    C1[containers / pods<br/>stdout JSON] --> A[Alloy]
    A -->|redact credentials<br/>parse JSON<br/>normalise level| L[(Loki)]
    L --> G[Grafana Explore / Logs dashboard]
    L --> D[GET /api/v1/devops/logs]
```

Every log line is stored with:

| Dimension | How | Kind |
|---|---|---|
| Environment | `environment` (Compose `APP_ENV`; Kubernetes namespace label `wavenexa.ai/environment`) | stream label |
| Service | `service` (Compose service / `app.kubernetes.io/name`) | stream label |
| Tier | `tier` (edge, app, ai, data, ops, observability) | stream label |
| Severity | `level` (error, warn, info, debug; Nest's `log` becomes `info`) | stream label |
| Organization | `organization_id`, from `organizationId` in API logs and the tenant path in gateway logs | structured metadata |
| Request | `request_id`, propagated by the gateway as `X-Request-Id` | structured metadata |
| Timestamp | the log's own `time` field | entry timestamp |

Organization and request ids are structured metadata, not labels. They can be filtered without
creating one index stream per tenant.

The logs cover:

- **Frontend**: the web container.
- **Backend and authentication**: api; auth requests are `route="auth"` in gateway logs, and API
  request logs carry `userId` and `apiKeyId`.
- **AI**: ai-worker, ai-gateway, ollama-qwen, knowledge-ingestion.
- **Workers**: worker.
- **Voice**: api-voice.
- **WhatsApp**: the `route="whatsapp"` gateway entries, plus API logs.
- **API gateway**: gateway.
- **DevOps audit trail**: devops-service `msg="audit"` lines.

Example queries (LogQL):

```logql
{environment="production", service="api"} | organization_id="3f2c…"                 # one tenant
{environment="production", level="error"}                                            # all errors
{service="gateway"} | json | route="ai" | status >= 500                              # failed AI replies
{service="devops-service"} |= `"msg":"audit"` | json | action=~"rollback|restart"     # operator actions
```

Retention per environment: `LOKI_RETENTION_PERIOD` (Compose) or the overlay setting (Kubernetes),
for example 7 days in development and 90 days in production. Credentials accidentally written to logs
(`Authorization`, `token=`, `password=`) are masked before storage. For large volumes, move Loki to
object storage (S3, Azure Blob, GCS) by changing `object_store` in `loki/loki.yaml`.
