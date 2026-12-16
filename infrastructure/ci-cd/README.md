# CI/CD

All pipeline logic lives in `scripts/ci/`. GitHub Actions, GitLab CI, Azure DevOps and Jenkins only decide *when* a stage runs and *which credentials* it gets. They all run the same scripts, so a change to a stage is made once.

| Stage | Script | Notes |
|---|---|---|
| Install | `scripts/ci/install.sh` | `npm ci` from the lockfile |
| Build | `scripts/ci/build.sh` | API, web (placeholder public URLs), agent type-check |
| Lint | `scripts/ci/lint.sh` | TypeScript, `docker compose config` per environment, `kubectl kustomize` per overlay, hadolint, shellcheck |
| Unit Test | `scripts/ci/test.sh` | web (Vitest), API unit (Jest), devops-service (`node --test`) |
| Security Scan | `scripts/ci/security-scan.sh`, `scan-images.sh` | npm audit, gitleaks, trivy fs + IaC config, CycloneDX SBOM, image CVEs |
| Build Containers | `scripts/ci/build-images.sh` | Image list in `scripts/ci/common.sh` (single source), OCI labels, multi-arch, SBOM + provenance when pushing |
| Push Images | `scripts/ci/push-images.sh` (or `PUSH=1` build) | `${IMAGE_REGISTRY}/wavenexa-<name>:${IMAGE_TAG}` |
| Deploy | `scripts/ci/deploy.sh <kubernetes\|compose> <env>` | Kubernetes: migrations Job → rollout. Compose: pull → `up --wait` |
| Health Check | `scripts/ci/health-check.sh <url>` | `/healthz`, `/api/v1/health`, `/api/v1/health/db`, web, DevOps cluster health |
| Rollback | `scripts/ci/rollback.sh <kubernetes\|compose> <env>` | Restores the exact pre-deploy revisions. Schema migrations are forward-only |

## Release flow

```
pull request ─► Install · Build · Lint · Test · Security ─► build images (no push) + image scan
main         ─► … ─► push images <sha>       ─► deploy staging    ─► health check ─► rollback on failure
tag v*       ─► … ─► push images <tag>       ─► approval ─► deploy production ─► health check ─► rollback on failure
```

- **Images are built once and promoted.** The same `api`, `worker`, `gateway`… image runs in every environment. Only configuration differs. The exception is `web`: Next.js inlines `NEXT_PUBLIC_*` at build time, so it is built per environment and tagged `<tag>-<env>` (from `infrastructure/compose/env/<env>.env`).
- **Tags:** git short SHA on `main`, the version on `v*` tags. Never deploy `latest`.
- **Migrations** run as a Kubernetes Job (or the `migrate` Compose service) before new code starts. A failed migration stops the deploy before anything is rolled out.

## Where each system's file is

| System | File | Setup |
|---|---|---|
| GitHub Actions | `.github/workflows/ci.yml`, `cd.yml`, `scheduled-security.yml`, `.github/dependabot.yml` | Environments `staging`/`production` (production: required reviewers). Vars: `IMAGE_REGISTRY`, `HEALTH_URL`, `DEPLOY_TARGET`. Secrets: `KUBE_CONFIG` (base64), optional `DEVOPS_API_TOKEN`, `IMAGE_REGISTRY_PASSWORD` |
| GitLab CI | `infrastructure/ci-cd/gitlab/gitlab-ci.yml` | Settings → CI/CD → General pipelines → *CI/CD configuration file* = that path. Environment-scoped variables `KUBE_CONFIG`, `HEALTH_URL`, `DEPLOY_TARGET`; protected environment `production` |
| Azure DevOps | `infrastructure/ci-cd/azure-devops/azure-pipelines.yml` (+ `deploy-job.yml`) | New pipeline → existing YAML. Variable groups `wavenexa-common`, `wavenexa-staging`, `wavenexa-production` (Key Vault-linked). Service connection `wavenexa-registry`. Approvals on environment `production` |
| Jenkins | `infrastructure/ci-cd/jenkins/Jenkinsfile` | Pipeline from SCM, script path as shown. Credentials `wavenexa-registry`, `wavenexa-kubeconfig-<env>`, `wavenexa-devops-token-<env>`; env `IMAGE_REGISTRY`, `HEALTH_URL_<ENV>` |

## Cluster credentials

Give CI a **namespace-scoped deployer** ServiceAccount, never cluster-admin. It needs to manage Deployments, StatefulSets, Jobs, CronJobs, Services, ConfigMaps, Secrets, PVCs, NetworkPolicies, HPAs and Ingresses in `wavenexa-<env>`. On a managed cluster, prefer short-lived OIDC credentials instead of a stored kubeconfig:

- **AWS:** `aws-actions/configure-aws-credentials`, then `aws eks update-kubeconfig`
- **Azure:** `azure/login`, then `az aks get-credentials`
- **Google Cloud:** `google-github-actions/auth`, then `get-gke-credentials`

## Running stages locally

```bash
bash scripts/ci/install.sh && bash scripts/ci/lint.sh && bash scripts/ci/test.sh
IMAGE_REGISTRY=ghcr.io/acme TARGET_ENV=staging bash scripts/ci/build-images.sh api web
bash scripts/deployment/deploy-k8s.sh staging <tag>      # DRY_RUN=1 for a server-side dry run
```
