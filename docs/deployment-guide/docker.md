# Docker and Docker Compose

## Images

Every image builds from the repository root. The build context is filtered by `/.dockerignore`, which
keeps secrets, local databases and `node_modules` out.

| Image | Dockerfile | Base | Runs as | Notes |
|---|---|---|---|---|
| `wavenexa-api` | `infrastructure/docker/api.Dockerfile` (target `runtime`) | node:24-alpine | `node` (1000) | Production dependencies only; tini + `secrets-env` |
| `wavenexa-api-migrate` | same file, target `migrate` | build stage | `node` | Prisma CLI + migrations |
| `wavenexa-web` | `infrastructure/docker/web.Dockerfile` | node:24-alpine | `node` | `next start`; built **per environment** because `NEXT_PUBLIC_*` are inlined; tag `<tag>-<env>` |
| `wavenexa-knowledge-ingestion` | `infrastructure/docker/knowledge-ingestion.Dockerfile` | python:3.13-slim | 65534 | Tesseract OCR included |
| `wavenexa-gateway` | `infrastructure/docker/gateway.Dockerfile` | nginx-unprivileged 1.28 | 101 | Both `gateway` and `ai-gateway` roles |
| `wavenexa-devops-service` | `infrastructure/docker/devops-service.Dockerfile` | node:24-alpine | `node` | Zero runtime dependencies; also the `health-monitor` |
| `wavenexa-backup` | `infrastructure/docker/backup.Dockerfile` | alpine 3.21 | 10001 | pg_dump, redis-cli, rclone, zstd, openssl, supercronic |

Common properties:

- **Multi-stage builds**: compilers and dev dependencies never reach runtime images. npm downloads use a
  BuildKit cache mount.
- **Non-root, minimal**: every image runs as an unprivileged user. Compose adds `cap_drop: [ALL]`,
  `no-new-privileges` and a read-only root filesystem with `tmpfs` for `/tmp`.
- **PID 1**: tini forwards signals and reaps zombies. NestJS shutdown hooks and Next.js close
  connections gracefully on `SIGTERM`.
- **Secrets entrypoint**: `/usr/local/bin/secrets-env` turns secret files (`SECRETS_DIR`, `VAR_FILE`) into
  environment variables just before `exec`. Secrets are never stored in the image or the container config.
- **Health checks**: every image declares a `HEALTHCHECK`, and Compose/Kubernetes probes use the same
  endpoints.
- **OCI labels**: `org.opencontainers.image.{version,revision,created}` come from CI (`VERSION`,
  `REVISION`, `CREATED` build args), and `APP_VERSION` inside the container matches the image tag.

Build one image by hand:

```bash
docker build -f infrastructure/docker/api.Dockerfile --target runtime -t wavenexa/wavenexa-api:dev .
```

CI builds, scans and pushes them all through `scripts/ci/build-images.sh`. The image list lives in one
place, `scripts/ci/common.sh`.

## Compose layout

```
infrastructure/compose/
├── compose.yaml                 application, AI, data and ops services (includes the next file)
├── compose.observability.yaml   Prometheus, Alertmanager, Loki, Alloy, Grafana, exporters
├── compose.tls.yaml             override: TLS at the gateway (staging/production on one host)
├── compose.gpu.yaml             override: NVIDIA GPU for the model server
├── compose.dev.yaml             override: publish Postgres/Redis/Prometheus on localhost (development)
├── env/<environment>.env        non-secret configuration per environment
└── secrets/<environment>/       one file per secret (generated, git-ignored)
```

```bash
bash scripts/deployment/generate-secrets.sh development        # once
bash scripts/deployment/compose.sh development up -d --build   # whole platform
bash scripts/deployment/compose.sh development ps
bash scripts/deployment/compose.sh development logs -f api
open http://localhost:8080                                      # gateway (web + /api/v1)
open http://localhost:3001                                      # Grafana (admin / secrets/development/GRAFANA_ADMIN_PASSWORD)
```

`compose.sh` picks the env file, the project name (`wavenexa-<env>`, so environments on one host never
collide) and the overrides: dev tools for development, TLS for staging/production, and GPU when
`GPU=1`.

Without the wrapper:

```bash
docker compose --env-file infrastructure/compose/env/development.env \
  -f infrastructure/compose/compose.yaml -f infrastructure/compose/compose.dev.yaml up -d --build
```

### Start-up order

```mermaid
flowchart LR
    PG[postgres healthy] --> MIG[migrate completed] --> API[api · api-voice · worker · ai-worker]
    RD[redis healthy] --> API
    OQ[ollama-qwen healthy] --> MP[model-pull completed]
    API --> GW[gateway]
    WEB[web] --> GW
    LOKI[loki healthy] --> ALLOY[alloy]
```

The API starts only after migrations succeed. The model download runs in parallel: until it finishes,
agent replies answer `503`, and everything else works. Every long-running service has
`restart: unless-stopped`, so a crashed container comes back, and unhealthy containers are reported by
`health-monitor` (and restarted when `AUTOHEAL=true`).

## Networks

| Network | Internal | Members | Purpose |
|---|---|---|---|
| `edge` | no | gateway | Published ports |
| `app` | no | gateway, web, API roles, devops, health-monitor, probes | Application traffic; egress to ElevenLabs, Twilio, OAuth, webhooks |
| `data` | **yes** | postgres, redis, API roles, migrate, backup, exporters | No internet, no AI tier |
| `ai` | **yes** | ai-gateway, ollama-qwen, knowledge-ingestion, API roles, ai-worker, model-pull, probes | AI isolation |
| `models` | no | ollama-qwen, knowledge-ingestion, backup | Egress for model downloads, crawling, off-site backups |
| `ops` | **yes** | docker-socket-proxy, devops-service, health-monitor, alloy, prometheus | Docker API access |
| `monitoring` | **yes** | observability stack, devops-service, health-monitor, exporters | Metrics and logs |
| `observability-edge` | no | grafana | Publishes the Grafana UI only |

## Volumes

| Volume | Mounted by | Content | Backed up by |
|---|---|---|---|
| `postgres-data` | postgres | Database (incl. knowledge base + embeddings) | `postgres`, `knowledge` |
| `redis-data` | redis | AOF/RDB | `redis` |
| `storage-data` | API roles, backup | Uploaded files, voice recordings (`STORAGE_DIR`) | `files` |
| `model-store` | ollama-qwen, backup (ro) | Ollama models | `models` (optional) |
| `backup-data` | backup, devops-service (ro) | Local backup archive + manifests | copy off-site with `BACKUP_REMOTE` |
| `prometheus-data`, `loki-data`, `grafana-data`, `alertmanager-data`, `alloy-data` | observability | Metrics, logs, dashboards state | `logs` (Loki) |

## Scaling on Compose

Stateless services scale horizontally on one host:

```bash
bash scripts/deployment/compose.sh production up -d --scale api=4 --scale api-voice=3 --scale ai-worker=2
```

Defaults per environment come from `*_REPLICAS` in the env file. The gateway re-resolves service names
every 10 s and spreads load across all replicas. Workers share their queues safely.
`ollama-qwen` replicas share the `model-store` volume. Use `compose.gpu.yaml` on a GPU host.
For automatic scaling and multi-host high availability, use Kubernetes ([kubernetes.md](kubernetes.md)).

## Logging

Containers log JSON to stdout. Docker's `json-file` driver rotates the logs (`LOG_MAX_SIZE`,
`LOG_MAX_FILES`), and Alloy ships them to Loki: see [monitoring-logging.md](monitoring-logging.md).

```bash
bash scripts/deployment/compose.sh production logs --since 10m api api-voice
```
