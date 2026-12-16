# Backup, recovery and disaster recovery

Implementation: `infrastructure/backup/` (scripts, `README.md`) and `infrastructure/docker/backup.Dockerfile`.
On Compose the `backup` service runs a scheduler. On Kubernetes, `backup-<target>` CronJobs run one-shot
Jobs. Both use the same image and scripts.

## What is backed up

| Target | Data | Method | Default schedule (UTC) |
|---|---|---|---|
| `postgres` | All application data: users, organizations, billing, voice, webhooks, knowledge base, pgvector embeddings | `pg_dump -Fc` | daily 02:00 |
| `knowledge` | Knowledge Platform tables only (fast, targeted restore) | data-only dump | daily 02:30 |
| `redis` | Cache, rate-limit counters | `redis-cli --rdb` | every 6 h |
| `files` | Uploaded files and voice recordings (`STORAGE_DIR`) | tar | daily 03:00 |
| `config` | Mounted configuration (Compose env files, monitoring config) | tar | weekly Sun 04:00 |
| `logs` | Loki data | tar | weekly Sun 05:00 |
| `models` | Ollama model store (re-downloadable, large) | tar | off (`BACKUP_INCLUDE_MODELS=1`) |

Each artifact goes through **compress** (zstd), then **encrypt** (AES-256, key `BACKUP_ENCRYPTION_KEY`),
then **checksum** (sha256), then **upload** with rclone to `BACKUP_REMOTE`, which may be a local path,
S3, Azure Blob, GCS, Spaces/MinIO or SFTP. A JSON manifest (id, target, timings, status, size, location,
checksum) is written beside it. The DevOps API lists backups from these manifests. Retention pruning
runs after each success (`BACKUP_RETENTION_DAYS`).

Configuration and infrastructure are also in git, and secrets are in the secret manager. Both are part
of the recovery plan: back up the secret manager / Key Vault with its own native mechanism.

## Operating backups

```bash
# On demand
bash scripts/deployment/backup.sh  compose     production postgres
bash scripts/deployment/backup.sh  kubernetes  production all

# Restore (verifies the checksum, decrypts, restores)
bash scripts/deployment/restore.sh compose     production postgres latest
bash scripts/deployment/restore.sh kubernetes  production files files-20261216T030000Z

# Through the DevOps API (operator role)
curl -H "Authorization: Bearer $DEVOPS_API_TOKEN" $URL/api/v1/devops/backups
curl -X POST -H "Authorization: Bearer $DEVOPS_API_TOKEN" -H 'content-type: application/json' \
     -d '{"target":"postgres"}' $URL/api/v1/devops/backups
```

Monitoring: the `BackupFailed` (log-based), `BackupJobFailed` and `BackupMissing` (no success in 48 h)
alerts are critical.

## Recovery objectives

| Tier | RPO (max data loss) | RTO (time to restore) | How |
|---|---|---|---|
| Production with managed PostgreSQL (recommended) | ≤ 5 min | < 1 h | Provider point-in-time recovery (RDS/Aurora, Azure Flexible Server, Cloud SQL, DO Managed) plus the daily logical dumps above as an independent copy |
| Production with in-cluster PostgreSQL | 24 h (dump interval) | 1–2 h | Daily `pg_dump`; shorten the schedule or add WAL archiving (pgBackRest / WAL-G) for a lower RPO |
| Uploaded files / voice recordings | 24 h | < 1 h | `files` target, or object-store versioning when storage moves to S3/Blob/GCS |
| Redis | 6 h (cache only) | minutes | Redis holds no system-of-record data: an empty cache is acceptable |
| Models | n/a | 10–30 min | Re-pull (`model-pull`) or restore `models` |

## Recovery strategy (single failures)

| Failure | Detection | Automatic response | Manual action |
|---|---|---|---|
| Container/pod crash | exit, liveness probe | restart (`unless-stopped` / kubelet) | `PodCrashLooping` alert → inspect logs |
| Unhealthy replica | readiness probe, health-monitor | removed from load balancing; Compose `AUTOHEAL` restarts | – |
| Bad release | rollout status, post-deploy health check | `scripts/ci/rollback.sh` / `rollout undo` | fix forward |
| Node loss (Kubernetes) | node NotReady | pods rescheduled; PDBs keep capacity; topology spread across zones | replace node (autoscaler) |
| Database unreachable | readiness `/health/db`, `PostgresDown` | API replicas leave the load balancer; liveness keeps them alive (no restart storm) | fail over (managed) or restore |
| Model server down | `ollama-qwen` probe | ai-gateway retries other replicas; agent replies `503` with everything else up | scale / restart |
| Queue backlog | `QueueBacklog` | KEDA/HPA adds workers | check failing jobs |
| Data corruption / bad migration | alerts, users | – | restore `postgres` (or point-in-time) into a new database, verify, switch `DATABASE_URL` |

## Disaster recovery (region or cluster loss)

1. **Prepare** (continuously): backups go to a bucket in a **second region**, with object lock or
   versioning; the managed database has cross-region replicas or backup copies; images are in a
   registry replicated to the DR region; infrastructure is defined in git.
2. **Declare** the incident and freeze deployments.
3. **Provision** a cluster in the DR region (Terraform/console), install ingress, cert-manager,
   External Secrets (pointing at the DR secret store) and, optionally, KEDA.
4. **Data**: promote the database replica, or restore the latest `postgres` backup into a new instance.
   Restore `files` to the new storage.
5. **Deploy**: `scripts/deployment/deploy-k8s.sh production <last-good-tag>`. Migrations are idempotent.
6. **Switch traffic**: update DNS / global load balancer to the DR ingress. TTLs should be short (60 s).
7. **Verify**: `scripts/deployment/health-check.sh`, the Grafana overview, and sample tenant logins.
8. **Afterwards**: rebuild the primary region, then fail back with the same procedure in reverse.

Test the plan: restore the latest backups into the `testing` environment at least monthly (automated
restore drills), and run a full DR exercise twice a year.
