# WaiveNexa AI — Deployment & DevOps guide

The DevOps layer runs WaiveNexa AI on a laptop, a single VM (Docker Compose) or any Kubernetes cluster
(AWS, Azure, Google Cloud, DigitalOcean, self-hosted). It covers four environments: development,
testing, staging and production.

It is purely additive. Application code, authentication, APIs and UI are unchanged. The existing
services run in containers, configured only through environment variables and secret files.

## Quick start (local, Docker)

```bash
bash scripts/deployment/generate-secrets.sh development
bash scripts/deployment/compose.sh development up -d --build
# Platform: http://localhost:8080      Grafana: http://localhost:3001
# First start downloads the Qwen model (~4.7 GB): agent replies return 503 until model-pull finishes.
bash scripts/deployment/compose.sh development ps
```

On Kubernetes:

```bash
bash scripts/deployment/generate-secrets.sh development          # dev/testing secrets for kustomize
kubectl apply -k infrastructure/kubernetes/observability          # once per cluster
bash scripts/deployment/deploy-k8s.sh development <image-tag>     # migrations → rollout → health check
```

## Guide

| Topic | Document |
|---|---|
| Services, request flow, isolation model, twelve-factor | [architecture.md](architecture.md) |
| Images, Compose files, networks, volumes, start-up order | [docker.md](docker.md) |
| Kubernetes layout, overlays, components, deployment flow | [kubernetes.md](kubernetes.md) |
| Ports, routing, service discovery, network policies | [networking.md](networking.md) |
| Autoscaling (HPA, KEDA), Compose scaling, model tier | [scaling.md](scaling.md) |
| Metrics, dashboards, alerts, centralized logs | [monitoring-logging.md](monitoring-logging.md) |
| HTTPS, rate limiting, firewalls, RBAC, audit, container security | [security.md](security.md) |
| Secret inventory, Compose / Kubernetes / CI secrets, rotation | [secrets-management.md](secrets-management.md) |
| Development, testing, staging, production | [environments.md](environments.md) |
| Pipelines, deployment strategy, rollback | [ci-cd.md](ci-cd.md) |
| Backups, restore, recovery strategy, disaster recovery | [backup-recovery.md](backup-recovery.md) |
| DevOps control-plane API | [devops-api.md](devops-api.md) |
| AWS / Azure / GCP / DigitalOcean / self-hosted | [cloud-providers.md](cloud-providers.md) |

## Folder structure

```
.
├── apps/ · services/ · packages/           application (unchanged)
│   └── backend/existing-services/devops-service/            DevOps control-plane API + health monitor (new)
├── infrastructure/
│   ├── docker/                             Dockerfiles + secrets-env entrypoint shim
│   ├── nginx/                              API gateway / AI gateway configuration (templated)
│   ├── compose/                            Docker Compose: platform, observability, overrides,
│   │   ├── env/<environment>.env           per-environment configuration
│   │   └── secrets/<environment>/          per-environment secrets (generated, git-ignored)
│   ├── kubernetes/                         Kustomize: base, components, overlays, observability
│   ├── monitoring/                         Prometheus rules, Loki config + rules, Alloy, Alertmanager,
│   │                                       Grafana dashboards, exporters (shared by Compose and K8s)
│   ├── backup/                             backup / restore scripts
│   └── ci-cd/                              GitLab CI, Azure DevOps, Jenkins definitions
├── .github/workflows/                      GitHub Actions (CI, CD, scheduled security)
├── scripts/
│   ├── ci/                                 pipeline stages (shared by every CI system)
│   └── deployment/                         compose, deploy, rollback, health check, secrets, backup
└── docs/deployment-guide/                  this guide
```

Logs are not stored in the repository: they stream to Loki, with retention set per environment.
