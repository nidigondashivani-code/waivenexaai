# Networking and service communication

## Ports

Every port is configurable through the environment. The defaults are:

| Service | Port (env) | Protocol | Exposed |
|---|---|---|---|
| gateway | 8080 (`NGX_PORT`), 8443 (`NGX_TLS_PORT`) | HTTP / HTTPS | published (Compose `GATEWAY_HTTP(S)_PORT`); Ingress backend (Kubernetes) |
| web | 3000 (`PORT` / `WEB_PORT`) | HTTP | internal |
| api, api-voice, worker, ai-worker | 4000 (`PORT` / `API_PORT`) | HTTP | internal |
| knowledge-ingestion | 4101 (fixed by the service) | HTTP | internal |
| ai-gateway | 8080 (`NGX_PORT` / `AI_GATEWAY_PORT`) | HTTP | internal (AI tier) |
| ollama-qwen | 11434 (`OLLAMA_PORT`) | HTTP | internal (AI tier, ai-gateway only) |
| devops-service | 4300 (`PORT` / `DEVOPS_PORT`) | HTTP | through the gateway `/api/v1/devops/` |
| health-monitor | 4310 (`HEALTH_MONITOR_PORT`) | HTTP | internal (metrics) |
| postgres / redis | 5432 / 6379 | TCP | internal (data tier); Compose dev override publishes on localhost |
| grafana | 3000 (`GRAFANA_PORT` published on `127.0.0.1`) | HTTP | operators |
| prometheus / alertmanager / loki | 9090 / 9093 / 3100 | HTTP | internal |

## Service discovery and load balancing

- **Compose**: Docker's embedded DNS (`127.0.0.11`) resolves a service name to every replica. The gateway
  re-resolves every 10 s (`resolver … valid=10s` + `server … resolve`) and balances with `least_conn`.
- **Kubernetes**: each workload has a ClusterIP Service. kube-proxy (or Cilium) spreads connections across
  ready pods, and only pods passing their readiness probe receive traffic. The gateways use the FQDN
  (`api.wavenexa-<env>.svc.cluster.local`), because nginx's runtime resolver does not apply DNS search
  domains.
- **Long-lived streams** (voice audio, SSE agent replies) are pinned to a replica for their lifetime.
  `least_conn` keeps new streams on the least-loaded replica.

## Layered routing

```
Client ─► Ingress / LB ─► gateway ─┬─► web
                                    ├─► api ───────────┬─► postgres / redis
                                    ├─► api-voice ─────┤
                                    │                  ├─► ai-gateway ─► ollama-qwen (Qwen) ─► [future LLMs]
                                    │                  ├─► knowledge-ingestion
                                    │                  ├─► ElevenLabs (voice)
                                    │                  └─► Twilio (WhatsApp / SMS)
                                    └─► devops-service ─► Kubernetes API / Docker proxy, Prometheus, Loki, Alertmanager
worker    ─► postgres, customer webhook endpoints
ai-worker ─► postgres, knowledge-ingestion, ai-gateway
```

## Network isolation

### Docker Compose

Internal networks have no route to the internet. Membership is listed in [docker.md](docker.md#networks).

- The AI tier (`ai`) and the data tier (`data`) are separate networks. Only the API roles join both.
- Ollama and knowledge-ingestion reach the internet only through the `models` network (model downloads,
  crawling). Nothing on `models` can reach the database.
- Operational components reach the Docker API only through `docker-socket-proxy` on the internal `ops`
  network.

### Kubernetes NetworkPolicies

Every namespace starts with **default deny** (ingress and egress), plus DNS to kube-dns. Then:

| From | To | Port |
|---|---|---|
| ingress controller namespace | gateway | 8080 |
| gateway | web, api, api-voice, devops-service | 3000, 4000, 4300 |
| web | api (server-side `/api/knowledge` rewrite) | 4000 |
| api, api-voice, worker, ai-worker, db-migrate, backup, postgres-exporter | postgres | 5432 |
| api, api-voice, worker, ai-worker, backup, redis-exporter | redis | 6379 |
| api, api-voice, ai-worker | ai-gateway, knowledge-ingestion | 8080, 4101 |
| ai-gateway | ollama-qwen (and future model servers) | 11434 |
| model-pull | ollama-qwen | 11434 |
| api roles, worker, knowledge-ingestion | internet, **excluding** private ranges (RFC 1918, link-local, metadata endpoint) | 443, 80 (and 587/465 for SMTP) |
| ollama-qwen | internet (model registry) | 443 |
| devops-service | Kubernetes API, observability namespace, CI providers | 443/6443, 9090/3100/9093, 443 |
| backup | postgres, redis, object storage | 5432, 6379, 443 |
| `wavenexa-observability` namespace | metrics ports of every pod | scrape ports |
| health-monitor / blackbox | health endpoints of every service | service ports |

The data tier never accepts connections from the AI tier. Model servers accept connections only from
`ai-gateway` (and the model-pull Job). With `components/managed-data`, an extra policy allows egress to
the managed database/Redis CIDR.

## External dependencies (egress allow-list)

| Destination | Used by | Purpose |
|---|---|---|
| `api.elevenlabs.io` (or `ELEVENLABS_BASE_URL`) | api-voice | TTS, voices, cloning |
| `api.twilio.com` | api, worker | WhatsApp / SMS |
| OAuth providers (Google, Microsoft, GitHub) | api | sign-in |
| Stripe / Razorpay | api | billing |
| customer webhook URLs | worker | webhook delivery (private URLs refused by the API) |
| `registry.ollama.ai` | ollama-qwen (model pulls) | models |
| public websites | knowledge-ingestion | crawling (SSRF guarded in code + policy) |
| object storage | backup | off-site backups |

On a cloud firewall or egress proxy, restrict outbound traffic to these destinations for the strictest
setup.
