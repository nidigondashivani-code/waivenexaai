# CI/CD

Pipeline logic lives once, in `scripts/ci/*.sh`. GitHub Actions, GitLab CI, Azure DevOps and Jenkins only
decide when a stage runs and which credentials it gets. Setup per system:
[`infrastructure/ci-cd/README.md`](../../infrastructure/ci-cd/README.md).

## Flow

```mermaid
flowchart LR
    subgraph CI[Every push / pull request]
      I[Install<br/>npm ci] --> B[Build<br/>API · web · agents]
      B --> L[Lint<br/>tsc · compose config · kustomize · hadolint · shellcheck]
      L --> T[Unit tests<br/>Vitest · Jest · node --test]
      T --> S[Security scan<br/>npm audit · gitleaks · trivy fs/IaC · SBOM]
      S --> BI[Build containers<br/>buildx, OCI labels]
      BI --> SI[Scan images<br/>trivy]
    end
    SI -->|main / tag| P[Push images<br/>sha / version tags]
    P --> D1[Deploy staging<br/>migrate Job → rollout]
    D1 --> H1{Health check}
    H1 -->|fail| R1[Rollback]
    H1 -->|pass, tag v*| A[Approval]
    A --> D2[Deploy production]
    D2 --> H2{Health check}
    H2 -->|fail| R2[Rollback]
```

| Stage | Script | Fails the pipeline when |
|---|---|---|
| Install | `install.sh` | lockfile out of sync |
| Build | `build.sh` | API, web or agent compilation errors |
| Lint | `lint.sh` | type errors; invalid compose file or kustomize overlay; Dockerfile/shell findings |
| Unit Test | `test.sh` | any failing test |
| Security Scan | `security-scan.sh` | high/critical npm advisories, leaked secrets, HIGH/CRITICAL IaC or dependency CVEs (`TRIVY_SEVERITY`) |
| Build Containers | `build-images.sh` | build errors |
| Image scan | `scan-images.sh` | HIGH/CRITICAL image CVEs |
| Push Images | `push-images.sh` | registry errors |
| Deploy | `deploy.sh` → `deploy-k8s.sh` / Compose | migration Job fails, or rollout does not finish within `ROLLOUT_TIMEOUT` |
| Health Check | `health-check.sh` | gateway, API liveness, DB readiness or DevOps cluster health not OK after retries |
| Rollback | `rollback.sh` | – (runs automatically on deploy/health failure) |

## Deployment strategy

- **Build once, promote**: images are tagged with the git SHA (and the version on release tags), and
  every environment pulls the same digest. `web` is the only per-environment build (`<tag>-<env>`)
  because Next.js inlines public URLs.
- **Migrations first**: the `db-migrate` Job (Kubernetes) or `migrate` service (Compose) runs
  `prisma migrate deploy`. If it fails, nothing is rolled out. Migrations must stay backward compatible
  for one release (expand → migrate → contract), because rollback does not undo the schema.
- **Zero-downtime rollout**: `maxUnavailable: 0`, readiness gates, preStop drain and PDBs.
- **Rollback**: `kubectl rollout undo` for every app Deployment, back to the exact revisions recorded
  before the deploy (`.deploy-state/`). On Compose, `PREVIOUS_IMAGE_TAG` is redeployed. Operators can
  also roll back through `POST /api/v1/devops/deployments/{name}/rollback`.
- **Environments**: PR → testing (ephemeral or shared), `main` → staging, `v*` tag plus approval →
  production.
