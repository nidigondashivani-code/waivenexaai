# Environments

Four environments, each with its own database, secrets, configuration, storage and log stream. They use
the same images and the same compose files / kustomize base, and differ only in configuration.

| | Development | Testing | Staging | Production |
|---|---|---|---|---|
| Purpose | local work | CI end-to-end, QA | pre-release, production-like | customers |
| Compose env file | `env/development.env` | `env/testing.env` | `env/staging.env` | `env/production.env` |
| Kubernetes overlay | `overlays/development` | `overlays/testing` | `overlays/staging` | `overlays/production` |
| Namespace / project | `wavenexa-development` | `wavenexa-testing` | `wavenexa-staging` | `wavenexa-production` |
| `NODE_ENV` | development | production | production | production |
| Images | built locally | built by CI | registry, `main` SHA | registry, release tag |
| Database | own volume / in-cluster | own, recreated freely | own; in-cluster or managed | managed PostgreSQL (recommended) |
| Secrets | generated files | generated files | secret manager | secret manager |
| ElevenLabs | mock (`ELEVENLABS_MOCK=true`) | none | real (test key) | real |
| Model | qwen2.5:7b | qwen2.5:0.5b (fast CI) | qwen2.5:7b | qwen2.5:7b (GPU recommended) |
| Replicas | 1 each | 1 each | 2 for web/api/voice | 3+ with autoscaling |
| TLS | none (localhost) | none | gateway / ingress | gateway / ingress |
| Logs retention | 7 days | 2 days | 15 days | 90 days |
| Metrics retention | 7 days | 2 days | 15 days | 30 days |
| Backups | local, 7 days | local, 2 days | remote, 14 days | remote, 30 days, cross-region |
| DevOps API | open | open | VPN CIDR | VPN CIDR + approvals |
| Deploy trigger | manual | every PR / push | push to `main` | tag `v*` + approval |

## Independence

- **Database**: separate volume (Compose project) or StatefulSet/managed instance per namespace. A database
  is never shared between environments.
- **Secrets**: `secrets/<env>/` and `overlays/<env>/*.env`, or separate paths in the secret manager
  (for example `wavenexa/production/*`). Every environment generates its own keys.
- **Configuration**: one env file or overlay per environment. The base holds only shared defaults.
- **Storage**: separate `storage-data`/`model-store` volumes, or PVCs per namespace. Backups go to
  per-environment prefixes (`…/<env>/<target>/`).
- **Logging**: every log line carries `environment`. Retention is set per environment. Production
  should run on its own cluster with its own observability stack for complete separation.

## Adding configuration

1. Add the variable with a sensible default to `x-api-env` in `compose.yaml` (`${NAME:-default}`) and to
   `infrastructure/kubernetes/base` ConfigMap defaults.
2. Override it per environment in `env/<env>.env` / `overlays/<env>/config.env`.
3. If it is a secret, add it to `generate-secrets.sh`, the `x-api-secrets` list, and the
   ExternalSecret mapping instead.
