# Backups and restore

One image (`wavenexa/backup`, built from `infrastructure/docker/backup.Dockerfile`) backs up and restores every stateful part of the platform. Compose runs it as a long-lived scheduler. Kubernetes runs it once per CronJob.

| Target | What | How | Default schedule (UTC) |
|---|---|---|---|
| `postgres` | Whole database (users, orgs, voice, billing, knowledge base, pgvector embeddings) | `pg_dump -Fc` | daily 02:00 |
| `knowledge` | Knowledge Platform tables only, for restoring the knowledge base without touching anything else | data-only `pg_dump` of 13 tables | daily 02:30 |
| `redis` | Cache, rate-limit counters, sessions held in Redis | `redis-cli --rdb` | every 6 h |
| `files` | `STORAGE_DIR`: uploaded files and voice recordings | `tar` | daily 03:00 |
| `config` | Mounted configuration directories (`CONFIG_DIRS`) | `tar` | weekly, Sun 04:00 |
| `logs` | Loki data directory (`LOKI_DATA_DIR`), when mounted | `tar` | weekly, Sun 05:00 |
| `models` | Ollama model store; models can be pulled again, so this is off by default | `tar` | off |

`all` runs postgres, knowledge, redis, files, config and logs, plus models when `BACKUP_INCLUDE_MODELS=1`. A target whose source is not mounted or configured is recorded as `skipped`.

## Pipeline

```
source ─► zstd ─► [openssl AES-256-CBC, PBKDF2 200k, when BACKUP_ENCRYPTION_KEY is set] ─► sha256 ─► rclone ─► BACKUP_REMOTE/<target>/
```

Each backup produces three objects in `BACKUP_REMOTE/<target>/`:

- `<id>.<dump|rdb|tar>.zst[.enc]`: the artifact
- `<id>.sha256`: its checksum (restore refuses to run on a mismatch)
- `<id>.json`: the manifest

The id is `<target>-<UTC timestamp>`, for example `postgres-20261216T020000Z`. The manifest is also written locally to `BACKUP_MANIFEST_DIR`, where the DevOps API lists backups from:

```json
{"id":"postgres-20261216T020000Z","target":"postgres","startedAt":"…","finishedAt":"…",
 "status":"succeeded","sizeBytes":123456,"location":"s3:wavenexa-backups/production/postgres/postgres-20261216T020000Z.dump.zst.enc",
 "checksum":"sha256:…"}
```

`status` is `succeeded`, `failed` or `skipped`. Backups older than `BACKUP_RETENTION_DAYS` (default 14) are pruned after every successful run of that target.

## Storage: any cloud, no code changes

`BACKUP_REMOTE` is an [rclone](https://rclone.org) path. Remotes are configured entirely through environment variables, so credentials come from the secret store.

| Provider | `BACKUP_REMOTE` | Variables |
|---|---|---|
| Local disk / NFS | `/backups` (default) | none |
| AWS S3 | `s3:my-bucket/wavenexa/production` | `RCLONE_CONFIG_S3_TYPE=s3`, `RCLONE_CONFIG_S3_PROVIDER=AWS`, `RCLONE_CONFIG_S3_ENV_AUTH=true` (IRSA/instance role) or access keys |
| Azure Blob | `azure:backups/production` | `RCLONE_CONFIG_AZURE_TYPE=azureblob`, `RCLONE_CONFIG_AZURE_ACCOUNT`, `RCLONE_CONFIG_AZURE_ENV_AUTH=true` (workload identity) or `…_KEY` |
| Google Cloud Storage | `gcs:my-bucket/production` | `RCLONE_CONFIG_GCS_TYPE=google cloud storage`, `RCLONE_CONFIG_GCS_ENV_AUTH=true` (workload identity) |
| DigitalOcean Spaces / MinIO | `spaces:my-space/production` | `RCLONE_CONFIG_SPACES_TYPE=s3`, `…_PROVIDER=DigitalOcean` (or `Minio`), `…_ENDPOINT`, `…_ACCESS_KEY_ID`, `…_SECRET_ACCESS_KEY` |

Turn on object versioning or object lock on the bucket for immutable, ransomware-resistant copies. Use a bucket in another region for disaster recovery.

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | – | PostgreSQL connection; Prisma's `?schema=` is stripped |
| `REDIS_URL` | – | `redis://:password@redis:6379` |
| `STORAGE_DIR` | `/data/storage` | API storage volume, mounted read-only for backups |
| `OLLAMA_MODELS_DIR` | `/data/models` | Ollama model volume |
| `LOKI_DATA_DIR` | `/data/loki` | Loki volume |
| `CONFIG_DIRS` | `/config` | Space-separated directories |
| `BACKUP_REMOTE` | `/backups` | rclone destination |
| `BACKUP_MANIFEST_DIR` | `/var/lib/wavenexa/backups/manifests` | Local manifests (shared read-only with devops-service) |
| `BACKUP_RETENTION_DAYS` | `14` | Prune age; `0` keeps everything |
| `BACKUP_ENCRYPTION_KEY` | – | Turns on encryption. Keep a copy outside the platform: without it, backups cannot be restored |
| `BACKUP_ZSTD_LEVEL` | `10` | Compression level |
| `BACKUP_SCHEDULE_<TARGET>` | see table | Cron expression, or `off` |
| `BACKUP_INCLUDE_MODELS` | `0` | Include models in `all` |

Secrets can be passed as `<NAME>_FILE=/run/secrets/<NAME>`; the `secrets-env` entrypoint shim reads them.

## Running

```bash
# Compose
bash scripts/deployment/backup.sh  compose production postgres
bash scripts/deployment/restore.sh compose production postgres latest
# Kubernetes (Job created from CronJob backup-<target>)
bash scripts/deployment/backup.sh  kubernetes production all
bash scripts/deployment/restore.sh kubernetes production files files-20261216T030000Z
```

## Restore notes

- **Stop the writers first** (`api`, `api-voice`, `worker`, `ai-worker`) for `postgres`, `knowledge` and `files`, then start them again.
- `postgres` runs `pg_restore --clean --if-exists --single-transaction`: either the whole database is replaced or nothing changes.
- `knowledge` truncates the knowledge tables and loads the backup in one transaction. If a table outside the set references them, `TRUNCATE` fails and nothing changes. In that case, restore `postgres` instead.
- `redis` cannot be loaded into a running server. The restore writes `dump.rdb` to `REDIS_RESTORE_DIR`. Then stop Redis, copy the file over `dump.rdb` in the Redis data volume, delete `appendonlydir/` (the AOF takes precedence at start-up), and start Redis. Redis holds only cache, rate-limit and session data, so this is rarely needed.
- `config` is extracted to `RESTORE_DIR` for review. Configuration is applied from git, and secrets are restored from the secret manager.
- Database migrations are forward-only. Rolling back an application release does not revert the schema. Restore `postgres` from the backup taken before the release when that is required.

## Kubernetes configuration and secrets

Kubernetes objects are declarative and live in git (`infrastructure/kubernetes`), so git is their backup. Secrets live in the external secret manager (staging/production), which has its own versioning and backup. Backing up the cluster API itself (etcd, or Velero for PV snapshots) is the cluster operator's job and complements these application-level backups.
