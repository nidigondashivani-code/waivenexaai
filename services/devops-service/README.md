# devops-service — WaiveNexa AI DevOps control plane

Backend API for operating the platform: deployments, servers, containers, pods, metrics, logs, alerts,
autoscaling, CI/CD pipelines, backups and security events. There is no UI; the dashboard (or `curl`, CI jobs,
ChatOps) calls this API. The same image also runs the **health monitor**, which probes every service and
exports the results to Prometheus.

- **Zero runtime dependencies.** Node 24 runs the TypeScript sources directly (type stripping): no build
  step, no `node_modules` in the image, minimal supply-chain surface for a privileged component.
- **Isolated from the application.** It never touches application data or code. It talks only to the
  orchestrator (Kubernetes API, or Docker through a socket proxy), Prometheus, Loki, Alertmanager and the CI
  provider, each through an adapter chosen by environment variables.
- **Runtime-agnostic.** `ORCHESTRATOR=kubernetes | docker | none`. The same endpoints work on any cloud
  (EKS, AKS, GKE, DOKS, self-hosted k3s/kubeadm) or on a single Docker host.

## Run

```bash
npm run start -w @wavenexa/devops-service          # API on :4300
npm run health-monitor -w @wavenexa/devops-service # health monitor on :4310
npm test -w @wavenexa/devops-service               # node:test, no network
npm run typecheck -w @wavenexa/devops-service
```

Configuration: [`devops-service.env.example`](devops-service.env.example). Every setting is an environment
variable, and secrets can also be given as `<NAME>_FILE`; the image's `secrets-env` entrypoint resolves them.
Container image: [`infrastructure/docker/devops-service.Dockerfile`](../../infrastructure/docker/devops-service.Dockerfile).

## Security model

| | |
|---|---|
| Authentication | `Authorization: Bearer <token>`. An **operator token**: only its sha256 is configured, in `DEVOPS_API_TOKENS=role:label:sha256`. Or an **access token from the WaiveNexa API**: HS256 with `DEVOPS_JWT_SECRET` = the API's `JWT_ACCESS_SECRET`, with issuer, audience and expiry checked. |
| Authorization | `viewer` reads. `operator` also restarts, scales, rolls back, backs up and restores. `admin` also silences alerts and reads `/audit`. Users get a role only if their email is in `DEVOPS_{ADMIN,OPERATOR,VIEWER}_EMAILS`. |
| Audit | Every mutation, including denied and failed attempts, writes a JSON line `{"msg":"audit", actor, role, action, target, result, requestId}`, which Loki collects. 401/403 responses also log `auth_denied`. |
| Abuse limits | Per-actor rate limit on mutations, a 16 KiB JSON body limit, and path parameters validated by pattern. Clients pick metric presets and log filters: they never send PromQL or LogQL. |
| Data exposure | Upstream error bodies are logged at debug level, never returned. Container environment variables are never returned. |
| Production | It refuses to start with `APP_ENV=production` and no authentication configured. |
| Least privilege | Kubernetes: a namespaced Role for apps/batch/pods/events/autoscaling and read-only nodes; see `infrastructure/kubernetes`. Docker: the socket proxy is read-only unless the operator enables `POST`/`EXEC`. |

## Endpoints (prefix `/api/v1/devops`)

Full contract: [`openapi.yaml`](openapi.yaml). Success `{"data": …}`; error `{"error": {"code", "message", "requestId"}}`.

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | `/cluster/health` | viewer | Aggregate of `HEALTH_TARGETS` probes and workload readiness |
| GET | `/deployments`, `/deployments/:name` | viewer | Deployments/StatefulSets (or Compose services), revisions and events |
| POST | `/deployments/:name/restart` | operator | Rolling restart |
| POST | `/deployments/:name/scale` `{replicas}` | operator | Scale (Kubernetes) |
| POST | `/deployments/:name/rollback` `{revision?}` | operator | `kubectl rollout undo` equivalent (Kubernetes) |
| GET | `/servers` | viewer | Nodes / Docker host |
| GET | `/containers`, `/containers/:id` | viewer | Container status |
| POST | `/containers/:id/restart` | operator | Restart a container (Kubernetes: replace the pod) |
| GET | `/pods`, `/pods/:name`, `/pods/:name/logs` | viewer | Pods, events, recent logs |
| GET | `/metrics`, `/metrics/:preset?range=&step=` | viewer | Metric presets: CPU, RAM, disk, containers, request rate, error rate, p95 latency, AI, voice, WhatsApp, model requests, queue depth, database, Redis, service up |
| GET | `/monitoring/overview` | viewer | Health, alerts and headline metrics in one call |
| GET | `/logs` | viewer | Log search by service, level, environment, organization, request id, text and time window |
| GET | `/alerts` · POST `/alerts/silences` | viewer · admin | Alertmanager alerts and silences |
| GET | `/scaling` | viewer | HPA and KEDA ScaledObject status |
| GET | `/pipelines`, `/pipelines/:id` | viewer | CI/CD runs (GitHub Actions, GitLab CI, Azure DevOps, Jenkins) |
| GET · POST | `/backups` `{target}` | viewer · operator | Schedules, runs and stored backups; trigger a backup |
| POST | `/backups/:id/restore` `{target, confirm}` | operator | Restore; `confirm` must repeat the id |
| GET | `/security/events` | viewer | Audit records, auth denials, 401/403/429 responses and security alerts |
| GET | `/audit` | admin | This replica's recent control-plane actions |

Unauthenticated: `/livez`, `/readyz`, `/healthz`, and `/metrics` (Prometheus text; the service's own request counters).

## Integration contracts

- **Metrics.** Presets read the `wavenexa:*` recording rules (`wavenexa:requests:rate5m{route}`, `wavenexa:errors:rate5m{route}`,
  `wavenexa:gateway_request_duration_seconds:p95_5m{route}`, `wavenexa:ai_requests:rate5m`, `wavenexa:voice_requests:rate5m`,
  `wavenexa:whatsapp_requests:rate5m`, `wavenexa:model_requests:rate5m`). They also read `wavenexa_queue_depth{queue}`
  from postgres-exporter, node-exporter, cAdvisor/kubelet, `pg_stat_database_numbackends`, `redis_memory_used_bytes`
  and `wavenexa_service_up`. Override any preset with `METRIC_QUERY_<PRESET>`.
- **Logs.** Loki labels `service`, `environment` and `level`; structured metadata `organization_id` and `request_id`.
- **Backups.** Kubernetes: CronJobs `backup-<target>`, plus a suspended CronJob `restore-template` whose args expand
  `$(RESTORE_TARGET)` and `$(RESTORE_BACKUP_ID)` (set by the API on the created Job). Manual runs are labelled `wavenexa.ai/trigger=manual`. Docker: `docker exec backup
  /usr/local/bin/secrets-env /opt/wavenexa/backup/entrypoint.sh run <target>` (and `… restore <target> <id>`), through the
  secrets shim because exec'd processes do not inherit secrets loaded at container start. The listing reads manifests
  `{id, target, startedAt, finishedAt, status, sizeBytes, location, checksum}` from `BACKUP_MANIFEST_DIR`, where status
  `succeeded` (or `success`) means restorable.
- **Health monitor.** `HEALTH_TARGETS=name=http://host:port/path,name=tcp://host:port` exports
  `wavenexa_service_up{service,environment}` and `wavenexa_service_probe_duration_seconds`. It also serves `/status` (JSON), `/livez` and `/readyz`.
  `AUTOHEAL=true` (Docker only) restarts containers that are unhealthy `AUTOHEAL_THRESHOLD` checks in a row.
