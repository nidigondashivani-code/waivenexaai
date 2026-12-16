# Security architecture

Defense in depth, from the edge to the container. None of these controls changes application code. The
API keeps its own authentication, RBAC, Redis-backed throttling, Helmet headers and encryption at rest.

```mermaid
flowchart TD
    A[Internet] --> B[Cloud LB / WAF<br/>DDoS, TLS 1.2+]
    B --> C[Ingress / gateway<br/>TLS, HSTS, rate limits, body limits,<br/>security headers, request ids]
    C --> D[Application<br/>JWT, org RBAC, API keys, throttling]
    D --> E[Network policies / internal networks<br/>tier isolation, default deny]
    E --> F[Containers<br/>non-root, read-only fs, no capabilities,<br/>seccomp, resource limits]
    F --> G[Data<br/>encrypted secrets, encrypted backups,<br/>AES-256-GCM fields in DB]
```

## HTTPS / SSL

- **Kubernetes**: TLS terminates at the Ingress. Certificates come from cert-manager (Let's Encrypt or
  your CA) or the cloud's certificate manager (ACM, App Gateway, Google-managed). The gateway trusts
  `X-Forwarded-For` only from `NGX_TRUSTED_PROXY_CIDR`.
- **Compose staging/production**: `compose.tls.yaml` terminates TLS at the gateway. It uses TLS 1.2/1.3,
  HTTP/2, HSTS (2 years), a session cache without tickets, and an HTTP→HTTPS redirect. Mount
  `tls.crt`/`tls.key` from `TLS_CERT_DIR`.
- The API sets `COOKIE_SECURE=true` in staging/production, and the refresh cookie is `HttpOnly`/`SameSite`.
- Internal traffic stays on private networks. For mTLS between pods, add a service mesh (Linkerd or
  Istio): the manifests need no change.

## Rate limiting

| Layer | Scope | Setting |
|---|---|---|
| Gateway | per client IP, per gateway replica | `NGX_RATE_LIMIT_API` (r/s), `_WEB` (r/s), `_AUTH` (r/min), `_AI` (r/min), `_BURST`, `NGX_MAX_CONN_PER_IP`, `NGX_MAX_BODY_SIZE` |
| AI gateway | concurrent model calls | `NGX_AI_MAX_INFLIGHT` |
| API | per IP / user, shared across replicas through Redis | `THROTTLE_LIMIT`, `THROTTLE_AUTH_LIMIT`, `VOICE_SYNTHESIS_RATE_LIMIT`, `LLM_RATE_LIMIT` |
| DevOps API | per actor, mutations | built into devops-service |

The gateway turns away floods cheaply. The API's Redis limiter stays the authoritative, cluster-wide
limit.

## Firewall rules and network isolation

- **Compose**: only the gateway publishes ports. Grafana and the dev-only database ports bind to
  `127.0.0.1`. The `data`, `ai`, `ops` and `monitoring` networks are `internal` (no internet). The AI tier
  and the data tier share no network except through the API roles.
- **Kubernetes**: a default-deny NetworkPolicy for ingress and egress, then explicit allows per flow (see
  [networking.md](networking.md)). Application egress to the internet excludes private ranges, so a
  compromised pod cannot scan the VPC. Model servers have no egress except during model pulls.
- **Host / cloud firewall**: allow 80/443 to the load balancer only. Allow 22 or the Kubernetes API from
  a bastion/VPN. Restrict the DevOps API with `DEVOPS_ALLOW_CIDR` / `NGX_DEVOPS_ALLOW_CIDR` to the VPN
  range.

## RBAC

- **Application**: unchanged. Organization roles and permissions are enforced by the API.
- **DevOps API**: `viewer` (read), `operator` (restart, scale, rollback, backup, restore) and `admin`.
  Callers authenticate with hashed operator tokens (`DEVOPS_API_TOKENS`) or platform JWTs whose email is
  on `DEVOPS_*_EMAILS`.
- **Kubernetes**: one ServiceAccount per workload, with `automountServiceAccountToken: false` except
  where the API is needed. devops-service gets a namespaced Role (read workloads; patch/scale
  deployments; create Jobs) plus a read-only ClusterRole for nodes. The backup account can read
  ConfigMaps but never Secrets. CI deploys with a dedicated, namespace-scoped account per environment.
- **Grafana**: sign-up and anonymous access disabled, and the admin password comes from a secret. Add
  SSO (OAuth/SAML) in production.

## Secrets

All secrets live outside the codebase and the images. See [secrets-management.md](secrets-management.md).

## Audit logs

| Source | What | Where |
|---|---|---|
| API (existing) | organization audit log (`/organizations/{id}/audit`) | PostgreSQL |
| Gateway | every request: IP, route, status, organization, request id | Loki `service="gateway"` |
| DevOps API | every operator action: actor, role, action, target, result | Loki `msg="audit"`, `GET /api/v1/devops/audit` |
| Kubernetes | API server audit log | enable on the control plane (EKS/AKS/GKE audit logging) |
| CI/CD | who deployed what, when | pipeline history + deployment annotations |

## Container security

- Images: multi-stage, minimal bases, non-root users, OCI labels, no secrets in layers (`.dockerignore`
  excludes `.env*`, keys and local data).
- Runtime: `runAsNonRoot`, `readOnlyRootFilesystem`, `allowPrivilegeEscalation: false`, drop `ALL`
  capabilities, `seccompProfile: RuntimeDefault`. Namespaces enforce Pod Security Standards
  `restricted` (observability agents run in their own `privileged` namespace because they read host
  metrics and logs).
- Resource requests and limits on every container. ResourceQuota and LimitRange per namespace.
- Supply chain: `npm audit`, Trivy filesystem, IaC and image scans, gitleaks secret scanning, an SBOM
  per image, and Dependabot for npm, Docker and Actions (`scripts/ci/security-scan.sh`,
  `.github/workflows/scheduled-security.yml`). Pin base images by digest in production for full
  reproducibility.
- The Docker socket is never mounted into application containers. Compose uses a read-only socket proxy;
  restart/exec permissions are opt-in per environment.
