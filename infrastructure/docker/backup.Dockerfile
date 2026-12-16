# syntax=docker/dockerfile:1.7
# WaiveNexa AI — backup / restore runner (PostgreSQL, Redis, files, knowledge base, models, config, logs).
# Build from the repository root:
#   docker build -f infrastructure/docker/backup.Dockerfile -t wavenexa/backup .
#
# Modes (see infrastructure/backup/README.md):
#   cron                    long-running scheduler (Compose)
#   run <target>            one backup (Kubernetes CronJob)
#   restore <target> <id>   restore
#
# Alpine 3.21: postgresql17-client matches the pgvector/pgvector:pg17 server; redis provides redis-cli;
# rclone uploads to S3 / Azure Blob / GCS / DigitalOcean Spaces / local paths; supercronic is a cron
# made for containers (runs as non-root, logs JSON).

ARG ALPINE_VERSION=3.21
FROM alpine:${ALPINE_VERSION}

ARG APP_VERSION=dev
LABEL org.opencontainers.image.title="wavenexa-backup" \
      org.opencontainers.image.description="WaiveNexa AI backup and restore runner" \
      org.opencontainers.image.version="${APP_VERSION}"

# hadolint ignore=DL3018
RUN apk add --no-cache bash coreutils tar zstd openssl jq curl ca-certificates tzdata \
      postgresql17-client redis rclone supercronic \
 && addgroup -S -g 10001 backup \
 && adduser -S -D -H -u 10001 -G backup -h /var/lib/wavenexa backup \
 && mkdir -p /backups /var/lib/wavenexa/backups/manifests /tmp/backup \
 && chown -R backup:backup /backups /var/lib/wavenexa /tmp/backup

COPY --chmod=0755 infrastructure/docker/rootfs/usr/local/bin/secrets-env /usr/local/bin/secrets-env
COPY --chmod=0755 infrastructure/backup/lib.sh infrastructure/backup/backup.sh infrastructure/backup/restore.sh \
     infrastructure/backup/entrypoint.sh /opt/wavenexa/backup/

ENV APP_VERSION=${APP_VERSION} \
    SERVICE_NAME=backup \
    BACKUP_REMOTE=/backups \
    BACKUP_MANIFEST_DIR=/var/lib/wavenexa/backups/manifests \
    BACKUP_WORK_DIR=/tmp/backup \
    RCLONE_CONFIG=/tmp/backup/rclone.conf \
    HOME=/var/lib/wavenexa

USER 10001:10001
WORKDIR /var/lib/wavenexa
VOLUME ["/backups", "/var/lib/wavenexa/backups"]

# Scheduler liveness: supercronic is PID 1's child chain; one-shot modes exit on their own.
HEALTHCHECK --interval=60s --timeout=5s --start-period=30s --retries=3 \
  CMD pgrep -x supercronic >/dev/null || pgrep -f backup.sh >/dev/null || exit 1

ENTRYPOINT ["/usr/local/bin/secrets-env", "/opt/wavenexa/backup/entrypoint.sh"]
CMD ["cron"]
