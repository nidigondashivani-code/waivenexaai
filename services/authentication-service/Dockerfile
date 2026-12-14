# syntax=docker/dockerfile:1.7
# WaiveNexa AI — Foundation Platform API (NestJS). Build from the repository root:
#   docker build -f services/authentication-service/Dockerfile -t wavenexa/api .

ARG NODE_VERSION=24-alpine

# ── deps + build ────────────────────────────────────────────────────────────
FROM node:${NODE_VERSION} AS build
WORKDIR /repo
ENV NEXT_TELEMETRY_DISABLED=1
COPY . .
RUN npm ci --workspace @wavenexa/authentication-service --include-workspace-root \
 && npm run prisma:generate -w @wavenexa/authentication-service \
 && npm run build -w @wavenexa/authentication-service

# ── one-shot migrations (has the Prisma CLI) ────────────────────────────────
FROM build AS migrate
WORKDIR /repo/services/authentication-service
CMD ["npx", "prisma", "migrate", "deploy"]

# ── production dependencies only ────────────────────────────────────────────
FROM node:${NODE_VERSION} AS prod-deps
WORKDIR /repo
COPY . .
RUN npm ci --omit=dev --workspace @wavenexa/authentication-service --include-workspace-root=false --ignore-scripts \
 && mkdir -p services/authentication-service/node_modules

# ── production runtime ──────────────────────────────────────────────────────
FROM node:${NODE_VERSION} AS runtime
WORKDIR /repo
ENV NODE_ENV=production PORT=4000 STORAGE_DIR=/data/storage
COPY --from=prod-deps /repo/package.json ./
COPY --from=prod-deps /repo/node_modules ./node_modules
COPY --from=prod-deps /repo/services/authentication-service/package.json services/authentication-service/
COPY --from=prod-deps /repo/services/authentication-service/node_modules services/authentication-service/node_modules
COPY --from=build /repo/services/authentication-service/dist services/authentication-service/dist
# Database CA certificates referenced by DATABASE_SSL_CA (public certificates, not secrets).
COPY services/authentication-service/certs services/authentication-service/certs
RUN mkdir -p /data/storage && chown -R node:node /data
USER node
WORKDIR /repo/services/authentication-service
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD wget -qO- http://127.0.0.1:${PORT}/api/v1/health >/dev/null || exit 1
CMD ["node", "dist/main.js"]
