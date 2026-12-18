# Platform architecture

How WaiveNexa AI runs as containers: what each service is, how requests travel, and how the tiers are
isolated. The same design is used on Docker Compose and on Kubernetes; only the orchestration differs.

## Services

The application code is unchanged. The DevOps layer runs the existing code in a few **roles**:

| Service | Built from | Role | Tier |
|---|---|---|---|
| `gateway` | `infrastructure/nginx` (`NGX_ROLE=gateway`) | Single entry point: TLS (Compose), rate limits, path routing, JSON access logs | edge |
| `web` | `frontend` (Next.js) | Marketing site, dashboard UI, its own `/api/voice/*` and `/api/knowledge/*` route handlers | app |
| `api` | `backend` (NestJS) | Backend API: auth, organizations, billing, webhooks, knowledge, settings | app |
| `api-voice` | same image as `api` | The same API, receiving only voice and AI-agent traffic so it scales separately | app |
| `worker` | same image as `api` | Background jobs: webhook delivery and retries (`WEBHOOK_WORKER_INTERVAL_MS`) | app |
| `ai-worker` | same image as `api` | Inference worker: knowledge indexing and embeddings (`KNOWLEDGE_INDEXER_ENABLED`) | ai |
| `migrate` | same image, `migrate` target | One-shot `prisma migrate deploy` before every rollout | app |
| `knowledge-ingestion` | `backend/existing-services/knowledge-ingestion` (Python) | Text extraction (PDF/Office/OCR) and website crawling for the knowledge base | ai |
| `ai-gateway` | `infrastructure/nginx` (`NGX_ROLE=ai-gateway`) | The only path to model servers; blocks model-management APIs | ai |
| `ollama-qwen` | `ollama/ollama` | Model server for Qwen (`OLLAMA_MODEL`, default `qwen2.5:7b`) | ai |
| `model-pull` | `ollama/ollama` | One-shot: downloads the model into the shared model store | ai |
| `postgres` | `pgvector/pgvector` | PostgreSQL 17 with pgvector (application data and knowledge embeddings) | data |
| `redis` | `redis:7.4` | Cache, distributed rate-limit counters, permission cache | data |
| `devops-service` | `backend/existing-services/devops-service` | DevOps control-plane API (deployments, pods, metrics, logs, backups…) | ops |
| `health-monitor` | same image, `health-monitor` mode | Probes every service, exports `wavenexa_service_up`, optional auto-heal | ops |
| `backup` | `infrastructure/backup` | Scheduled and on-demand backups/restores to any rclone remote | ops |
| observability | Prometheus, Alertmanager, Loki, Alloy, Grafana, exporters | Metrics, logs, alerts, dashboards | observability |

The four API roles are one image. They differ only in environment variables, so every role always runs
the same tested code:

| Role | `WEBHOOK_WORKER_INTERVAL_MS` | `KNOWLEDGE_INDEXER_ENABLED` | Receives gateway traffic |
|---|---|---|---|
| `api` | `0` | `false` | `/api/v1/*`, `/docs` |
| `api-voice` | `0` | `false` | `/api/v1/organizations/{org}/voice/*` |
| `worker` | `5000` | `false` | none |
| `ai-worker` | `0` | `true` | none |

Both background loops claim work with row locks (`FOR UPDATE SKIP LOCKED`, or conditional updates), so
any number of worker replicas can run at once.

### Planned AI services

The prompt processor, agent runtime and memory service are not separate programs today: agent
replies, prompt assembly and conversation memory run inside the API (`api-voice`). Future LLMs, and
these services once they are extracted, plug in with
`infrastructure/kubernetes/components/ai-service-template` and `components/llm-model`. Each gets its
own Deployment, Service, autoscaler and network policy behind `ai-gateway`, without changes to the
existing services.

## Request flow

```mermaid
flowchart TD
    U[Browser / API client / WhatsApp & voice webhooks] -->|HTTPS| LB[Ingress or cloud load balancer<br/>TLS, WAF]
    LB --> GW[gateway<br/>rate limits · routing · access logs]
    GW -->|/ and /api/voice, /api/knowledge| WEB[web ×N]
    GW -->|/api/v1/*, /docs| API[api ×N]
    GW -->|/api/v1/organizations/*/voice/*| VOICE[api-voice ×N]
    GW -->|/api/v1/devops/*| OPS[devops-service]
    WEB -->|/api/knowledge rewrite| API
    API --> PG[(postgres)]
    API --> RD[(redis)]
    VOICE --> PG
    VOICE --> RD
    VOICE -->|agent replies| AIGW[ai-gateway]
    VOICE -->|TTS, voices| EL[ElevenLabs]
    API -->|messages| TW[Twilio: WhatsApp / SMS]
    W[worker ×N] --> PG
    W -->|webhook deliveries| EXT[customer endpoints]
    AIW[ai-worker ×N] --> PG
    AIW -->|extract / crawl| KI[knowledge-ingestion ×N]
    AIW -->|embeddings| AIGW
    API --> KI
    AIGW --> OQ[ollama-qwen ×N<br/>Qwen]
    AIGW -. future .-> OX[ollama-&lt;model&gt; / other LLMs]
    OQ --- MS[(model store)]
```

Routing at the gateway (`infrastructure/nginx/templates/gateway/`):

| Path | Upstream | Notes |
|---|---|---|
| `/api/v1/organizations/{org}/voice/agents/{id}/respond*` | `api-voice` | `route=ai`: AI rate limit, streaming, `NGX_STREAM_TIMEOUT` |
| `/api/v1/organizations/{org}/voice/*` | `api-voice` | `route=voice`: streaming audio |
| `/api/v1/auth/*` | `api` | `route=auth`: strict brute-force limit |
| `/api/v1/whatsapp/*` | `api` | `route=whatsapp`: reserved for WhatsApp webhooks |
| `/api/v1/devops/*` | `devops-service` | `route=devops`: CIDR allow-list, then token/JWT + RBAC |
| `/api/v1/*`, `/docs` | `api` | `route=api` |
| everything else | `web` | `route=web`, including the web app's own `/api/*` handlers |

Upstreams are resolved continuously (`server … resolve`), so scaling a service up or down needs no
gateway restart. Requests go to the least-busy replica (`least_conn`) over keep-alive connections. A
failed connection is retried once on another replica (`proxy_next_upstream`).

## Isolation model

- **Edge**: only the gateway accepts outside traffic. Grafana is published on localhost only (Compose),
  or behind the ingress with its own authentication (Kubernetes).
- **Data tier**: PostgreSQL and Redis sit on an internal network / behind network policies. Only the API
  roles, migrations, backups and exporters can reach them. The AI tier has no route to the data tier.
- **AI tier**: model servers accept connections only from `ai-gateway`. `ai-gateway` accepts only the
  API roles and `ai-worker`. Model pulls, deletes and pushes are blocked at the gateway. Ollama has no
  authentication, so it is never published.
- **Ops tier**: the DevOps API reaches the Docker API only through a read-only socket proxy (Compose),
  or the Kubernetes API with a namespace-scoped service account.

Details: [networking.md](networking.md), [security.md](security.md).

## Twelve-factor summary

| Factor | How |
|---|---|
| Config | All configuration through environment variables: `infrastructure/compose/env/<env>.env`, Kubernetes `config.env` ConfigMaps |
| Secrets | Files, never baked in: Compose secrets, Kubernetes Secrets / External Secrets, exported by the `secrets-env` shim |
| Backing services | PostgreSQL, Redis, Ollama, ElevenLabs and Twilio are attached by URL; swap in managed services by changing a URL |
| Build, release, run | Immutable images tagged with the git SHA; config is attached at deploy time |
| Processes | Stateless replicas; state lives in PostgreSQL, Redis and volumes |
| Port binding | Every port comes from the environment (`PORT`, `NGX_PORT`, …) |
| Concurrency | Scale by process type: `web`, `api`, `api-voice`, `worker`, `ai-worker`, `ollama-qwen` |
| Disposability | tini as PID 1, graceful shutdown hooks, readiness gates, preStop drains |
| Dev/prod parity | The same images and compose/kustomize bases in every environment |
| Logs | JSON on stdout, collected centrally (Alloy → Loki) |
| Admin processes | Migrations, model pulls, backups and restores run as one-off containers/Jobs from the same images |
