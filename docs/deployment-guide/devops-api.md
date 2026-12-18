# DevOps API (backend)

`backend/existing-services/devops-service` is the control-plane backend for a future DevOps dashboard: a backend only,
with no screens. It is a separate service with its own credentials, so the application API never holds
orchestrator permissions. It has zero runtime dependencies: TypeScript runs directly on Node 24.

- Base path: `/api/v1/devops` (through the gateway, which applies `NGX_DEVOPS_ALLOW_CIDR`).
- Contract: [`backend/existing-services/devops-service/openapi.yaml`](../../services/devops-service/openapi.yaml).
- Responses: `{ "data": … }` or `{ "error": { "code", "message", "requestId" } }`.

## Authentication and roles

| Method | How |
|---|---|
| Operator token | `Authorization: Bearer <token>`. The service stores only `role:sha256(token)` in `DEVOPS_API_TOKENS` and compares in constant time. `generate-secrets.sh` creates the first admin token |
| Platform JWT | The access token issued by the WaiveNexa API (HS256, issuer/audience checked). Roles come from `DEVOPS_ADMIN_EMAILS`, `DEVOPS_OPERATOR_EMAILS` and `DEVOPS_VIEWER_EMAILS`; authentication itself is unchanged |

| Role | Can |
|---|---|
| `viewer` | read everything except the audit trail |
| `operator` | viewer + restart, scale, rollback, backup, restore, container restart |
| `admin` | operator + alert silences, audit trail |

Every mutation is rate limited per actor and written to the audit log
(`{"msg":"audit", actor, role, action, target, result, requestId}`), which ships to Loki and is
readable at `GET /audit`. Restores must repeat the backup id as `confirm`.

## Endpoints

| Area | Method and path | Role |
|---|---|---|
| Health | `GET /livez`, `/readyz`, `/healthz`, `GET /metrics` (Prometheus) | none |
| Cluster health | `GET /cluster/health` | viewer |
| Deployments | `GET /deployments`, `GET /deployments/{name}` | viewer |
| Restart service | `POST /deployments/{name}/restart` | operator |
| Scaling | `POST /deployments/{name}/scale` `{replicas}`, `GET /scaling` (HPA / KEDA status) | operator / viewer |
| Rollback | `POST /deployments/{name}/rollback` `{revision?}` (Kubernetes) | operator |
| Servers | `GET /servers` (nodes, or the Docker host) | viewer |
| Containers | `GET /containers`, `GET /containers/{id}`, `POST /containers/{id}/restart` | viewer / operator |
| Pods | `GET /pods`, `GET /pods/{name}`, `GET /pods/{name}/logs` | viewer |
| Monitoring | `GET /monitoring/overview`, `GET /metrics/{preset}` | viewer |
| Logs | `GET /logs?service=&level=&environment=&organizationId=&requestId=&contains=&since=&start=&end=&limit=` | viewer |
| Alerts | `GET /alerts`, `POST /alerts/silences` | viewer / admin |
| Pipelines | `GET /pipelines`, `GET /pipelines/{id}` (GitHub, GitLab, Azure DevOps, Jenkins) | viewer |
| Backups | `GET /backups`, `POST /backups` `{target}`, `POST /backups/{id}/restore` `{target, confirm}` | viewer / operator |
| Security events | `GET /security/events` (auth failures, denied operations, security alerts) | viewer |
| Audit | `GET /audit` | admin |

Metric presets: `cpu`, `memory`, `disk`, `container_cpu`, `container_memory`, `request_rate`, `error_rate`, `latency_p95`, `ai_requests`,
`voice_requests`, `whatsapp_requests`, `model_requests`, `queue_depth`, `db_connections`,
`redis_memory`, `service_up`. Override any preset's PromQL with `METRIC_QUERY_<PRESET>`.

## Providers

| Concern | Kubernetes (`ORCHESTRATOR=kubernetes`) | Docker Compose (`ORCHESTRATOR=docker`) |
|---|---|---|
| Deployments | Deployments in `DEVOPS_NAMESPACE` | Compose services (`com.docker.compose.service`) |
| Restart | patches `restartedAt` (rolling restart) | container restart (proxy `ALLOW_RESTARTS=1`) |
| Scale | scale subresource | not supported: use `compose up --scale` |
| Rollback | previous ReplicaSet template (`rollout undo`) | `501`: redeploy the previous tag |
| Backups | Job from `backup-<target>` CronJob | exec in the `backup` container (proxy `EXEC=1`) |
| Restore | Job from `restore-template` | exec in the `backup` container |
| Metrics / logs / alerts | Prometheus / Loki / Alertmanager | same |

The Kubernetes ServiceAccount is namespace-scoped: it can read workloads, patch/scale deployments,
delete pods and create Jobs. Its only cluster-wide permission is reading nodes. On Compose, the service
sees Docker only through the socket proxy, which is read-only unless the environment opts in.

## Health monitor

The same image in `health-monitor` mode probes `HEALTH_TARGETS`
(`name=http://host:port/path,name=tcp://host:port`) every `HEALTH_INTERVAL_SECONDS`. It exports
`wavenexa_service_up{service}` and `wavenexa_service_probe_duration_seconds{service}`, and serves
`/status`. With `AUTOHEAL=true` (Compose), it restarts containers that Docker reports unhealthy
`AUTOHEAL_THRESHOLD` times in a row.

## Examples

```bash
T=$(cat infrastructure/compose/secrets/production/DEVOPS_API_TOKEN)
curl -H "Authorization: Bearer $T" https://app.example.com/api/v1/devops/cluster/health
curl -H "Authorization: Bearer $T" "https://app.example.com/api/v1/devops/logs?service=api&level=error&since=1h"
curl -X POST -H "Authorization: Bearer $T" -H 'content-type: application/json' \
     -d '{"replicas":5}' https://app.example.com/api/v1/devops/deployments/api-voice/scale
```
