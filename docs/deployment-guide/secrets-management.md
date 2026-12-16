# Secrets management

No secret lives in the repository, an image, a compose file or a ConfigMap. Applications still read plain
environment variables (twelve-factor). The `secrets-env` entrypoint shim loads secret files into the
environment of the one process that needs them, just before it starts.

## Inventory

| Secret | Used by | Notes |
|---|---|---|
| `DATABASE_URL`, `DIRECT_URL` | API roles, migrate, backup | Contain the DB password. Managed DB: point at the provider |
| `REDIS_URL` | API roles, backup | `redis://:password@host:6379` |
| `POSTGRES_PASSWORD` | postgres, postgres-exporter | In-cluster database only |
| `REDIS_PASSWORD` | redis, redis-exporter | In-cluster Redis only |
| `JWT_ACCESS_SECRET` | API roles | Signs access tokens. Also copied as `DEVOPS_JWT_SECRET` |
| `TOKEN_HASH_SECRET` | API roles | HMAC pepper for OTPs |
| `DATA_ENCRYPTION_KEY` | API roles | 32-byte key: AES-256-GCM for webhook secrets, integration credentials, TOTP, voice provider keys |
| `ELEVENLABS_API_KEY` | API roles | Voice |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` | API roles | WhatsApp / SMS |
| `GOOGLE_/MICROSOFT_/GITHUB_CLIENT_SECRET` | API roles | OAuth sign-in |
| `STRIPE_SECRET_KEY`, `RAZORPAY_KEY_SECRET` | API roles | Billing |
| `SUPABASE_SERVICE_ROLE_KEY` | API roles | Optional |
| `KNOWLEDGE_INGESTION_TOKEN`, `KNOWLEDGE_EMBEDDING_TOKEN` | API roles, knowledge-ingestion | Service-to-service |
| `DEVOPS_API_TOKENS`, `DEVOPS_JWT_SECRET`, `GITHUB_TOKEN` | devops-service | Operator token hashes, JWT verification, pipeline status |
| `GRAFANA_ADMIN_PASSWORD` | grafana | |
| `BACKUP_ENCRYPTION_KEY`, `RCLONE_CONFIG_*` | backup | **Keep an offline copy**: backups cannot be restored without it |
| SMTP credentials, `OPENAI_API_KEY` | – | Reserved; no service reads them yet |

Non-secret identifiers (OAuth client IDs, Twilio sender numbers, `RAZORPAY_KEY_ID`) are configuration
and live in the env files / ConfigMaps.

## Docker Compose

```bash
bash scripts/deployment/generate-secrets.sh production    # random values, chmod 600, never overwrites
$EDITOR infrastructure/compose/secrets/production/ELEVENLABS_API_KEY
```

- Files: `infrastructure/compose/secrets/<env>/<NAME>` (git-ignored). Compose mounts each one read-only
  at `/run/secrets/<NAME>`, and only into the services that list it.
- Images set `SECRETS_DIR=/run/secrets`. The shim exports each file as `NAME`, unless `NAME` is
  already set. `NAME_FILE=/path` works too. A missing file stops start-up with a clear error.
- On servers, populate the directory from your secret manager at deploy time (for example
  `aws secretsmanager get-secret-value`, `az keyvault secret show`, `vault kv get`) instead of keeping
  long-lived copies.

## Kubernetes

- **development / testing**: `secretGenerator` from git-ignored files
  `overlays/<env>/{secrets,postgres,redis,devops,backup,grafana}.env`, created by
  `generate-secrets.sh`. Secret names get a content hash, so changing a value rolls the pods.
- **staging / production**: the `external-secrets` component. External Secrets Operator syncs
  `wavenexa-secrets`, `postgres-credentials`, `redis-credentials`, `devops-secrets` and `backup-secrets`
  from a `ClusterSecretStore` named `wavenexa-secret-store`. That store is backed by AWS Secrets Manager,
  Azure Key Vault, Google Secret Manager or HashiCorp Vault, and authenticated with workload identity
  (IRSA / Azure Workload Identity / GKE WI), so no static cloud keys are needed.
- Enable envelope encryption of Secrets at rest on the cluster (KMS provider: EKS/AKS/GKE all support it).
- Pods receive secrets as environment variables from the Secret, never in a ConfigMap. Logs redact
  accidental credential output.

## CI/CD

Pipeline credentials (registry login, kubeconfig or OIDC role, SSH key for Compose hosts) live in the CI
system's secret store: GitHub environments, GitLab protected variables, Azure DevOps variable groups /
Key Vault links, Jenkins credentials. Production environments require approval. Prefer OIDC federation
to clouds over long-lived keys.

## Rotation

| Secret | Procedure | Impact |
|---|---|---|
| `JWT_ACCESS_SECRET` | update the secret (and `DEVOPS_JWT_SECRET`), then roll the API roles and devops-service | Access tokens re-issue on the next refresh (15 min TTL) |
| `TOKEN_HASH_SECRET` | update, then roll | Pending OTPs become invalid |
| `DATA_ENCRYPTION_KEY` | **Do not simply replace it**: stored ciphertext needs the old key. Rotation needs a re-encryption migration | – |
| DB / Redis passwords | `ALTER ROLE … PASSWORD`, `CONFIG SET requirepass`, update `*_URL` + `*_PASSWORD`, roll | Brief reconnect |
| Provider keys | update the secret, then roll | None |
| `DEVOPS_API_TOKENS` | add the new `role:sha256` entry, distribute, remove the old one | None |
| `BACKUP_ENCRYPTION_KEY` | new key applies to new backups; **keep old keys** until their backups expire | None |
