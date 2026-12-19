# syntax=docker/dockerfile:1.7
# WaiveNexa AI — backend API image (backend, Express).
#
# One image, several roles chosen at runtime by environment only (no code differences):
#   api / api-voice  HTTP API        WEBHOOK_WORKER_INTERVAL_MS=0     KNOWLEDGE_INDEXER_ENABLED=false
#   worker           background jobs WEBHOOK_WORKER_INTERVAL_MS=5000  KNOWLEDGE_INDEXER_ENABLED=false
#   ai-worker        AI indexing     WEBHOOK_WORKER_INTERVAL_MS=0     KNOWLEDGE_INDEXER_ENABLED=true
#
# Targets (build from the repository root):
#   docker build -f infrastructure/docker/api.Dockerfile --target runtime -t wavenexa/api .
#   docker build -f infrastructure/docker/api.Dockerfile --target migrate -t wavenexa/api-migrate .

ARG NODE_IMAGE=node:24-alpine

# ── build: install workspace deps, generate the Prisma client, compile ───────────────────────────
FROM ${NODE_IMAGE} AS build
WORKDIR /repo
COPY . .
RUN --mount=type=cache,target=/root/.npm \
    npm ci --workspace @wavenexa/api --include-workspace-root --no-audit --no-fund \
 && npm run prisma:generate -w @wavenexa/api \
 && npm run build -w @wavenexa/api

# ── shared base: tini (PID 1, signal forwarding) + secrets-env shim ──────────────────────────────
FROM ${NODE_IMAGE} AS base
RUN apk add --no-cache tini
COPY --chmod=0755 infrastructure/docker/rootfs/usr/local/bin/secrets-env /usr/local/bin/secrets-env
RUN sed -i 's/\r$//' /usr/local/bin/secrets-env

# ── migrate: one-shot `prisma migrate deploy` (has the Prisma CLI and the migrations) ────────────
FROM build AS migrate
RUN apk add --no-cache tini
COPY --chmod=0755 infrastructure/docker/rootfs/usr/local/bin/secrets-env /usr/local/bin/secrets-env
RUN sed -i 's/\r$//' /usr/local/bin/secrets-env && chown -R node:node /repo/backend
USER node
WORKDIR /repo/backend
ENTRYPOINT ["/sbin/tini", "--", "/usr/local/bin/secrets-env"]
CMD ["npx", "--no-install", "prisma", "migrate", "deploy"]

# ── prod-deps: production dependencies only ──────────────────────────────────────────────────────
FROM ${NODE_IMAGE} AS prod-deps
WORKDIR /repo
COPY . .
RUN --mount=type=cache,target=/root/.npm \
    npm ci --omit=dev --workspace @wavenexa/api --include-workspace-root=false \
           --ignore-scripts --no-audit --no-fund \
 && mkdir -p backend/node_modules

# ── runtime ──────────────────────────────────────────────────────────────────────────────────────
FROM base AS runtime
ARG VERSION=dev
ARG REVISION=unknown
ARG CREATED=unknown
LABEL org.opencontainers.image.title="wavenexa-api" \
      org.opencontainers.image.description="WaiveNexa AI backend API and workers" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}" \
      org.opencontainers.image.created="${CREATED}" \
      org.opencontainers.image.vendor="WaiveNexa AI"
ENV NODE_ENV=production \
    PORT=4000 \
    LOG_FORMAT=json \
    STORAGE_DIR=/data/storage \
    APP_VERSION=${VERSION} \
    SERVICE_NAME=api
WORKDIR /repo
COPY --from=prod-deps /repo/package.json ./
COPY --from=prod-deps /repo/node_modules ./node_modules
COPY --from=prod-deps /repo/backend/package.json backend/
COPY --from=prod-deps /repo/backend/node_modules backend/node_modules
COPY --from=build /repo/backend/dist backend/dist
# OpenAPI document served at /docs.
COPY backend/docs backend/docs
# Public CA certificates referenced by DATABASE_SSL_CA (not secrets).
COPY backend/certs backend/certs
RUN mkdir -p /data/storage && chown -R node:node /data
USER node
WORKDIR /repo/backend
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/v1/health" >/dev/null || exit 1
ENTRYPOINT ["/sbin/tini", "--", "/usr/local/bin/secrets-env"]
CMD ["node", "dist/server.js"]
