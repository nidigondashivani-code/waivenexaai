# syntax=docker/dockerfile:1.7
# WaiveNexa AI — web app image (apps/web, Next.js).
#
# NEXT_PUBLIC_* values are inlined into the browser bundle at build time, so this image is built once
# per environment (build args come from infrastructure/compose/env/<env>.env; see scripts/ci/build-images.sh).
#   docker build -f infrastructure/docker/web.Dockerfile \
#     --build-arg NEXT_PUBLIC_API_URL=https://app.example.com/api/v1 \
#     --build-arg NEXT_PUBLIC_SITE_URL=https://app.example.com -t wavenexa/web .
#
# The app is served with `next start` (next.config.ts is unchanged, no standalone output), which loads
# next.config.ts at start-up and therefore needs the `typescript` package at runtime.

ARG NODE_IMAGE=node:24-alpine

# ── build ────────────────────────────────────────────────────────────────────────────────────────
FROM ${NODE_IMAGE} AS build
WORKDIR /repo
ENV NEXT_TELEMETRY_DISABLED=1
ARG NEXT_PUBLIC_API_URL=http://localhost:8080/api/v1
ARG NEXT_PUBLIC_SITE_URL=http://localhost:8080
ARG NEXT_PUBLIC_AUTH_PROVIDER=api
ARG NEXT_PUBLIC_DATA_SOURCE=api
# Server-side rewrite target for /api/knowledge/* (resolved inside the cluster / compose network).
ARG KNOWLEDGE_API_ORIGIN=http://api:4000/api/v1
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL} \
    NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL} \
    NEXT_PUBLIC_AUTH_PROVIDER=${NEXT_PUBLIC_AUTH_PROVIDER} \
    NEXT_PUBLIC_DATA_SOURCE=${NEXT_PUBLIC_DATA_SOURCE} \
    KNOWLEDGE_API_ORIGIN=${KNOWLEDGE_API_ORIGIN}
COPY . .
RUN --mount=type=cache,target=/root/.npm \
    npm ci --workspace @wavenexa/web --workspace @wavenexa/ui-components --include-workspace-root \
           --no-audit --no-fund \
 && npm run build -w @wavenexa/web

# ── prod-deps ────────────────────────────────────────────────────────────────────────────────────
FROM ${NODE_IMAGE} AS prod-deps
WORKDIR /repo
COPY . .
RUN --mount=type=cache,target=/root/.npm \
    npm ci --omit=dev --workspace @wavenexa/web --workspace @wavenexa/ui-components \
           --include-workspace-root=false --ignore-scripts --no-audit --no-fund \
 && mkdir -p apps/web/node_modules

# ── runtime ──────────────────────────────────────────────────────────────────────────────────────
FROM ${NODE_IMAGE} AS runtime
ARG VERSION=dev
ARG REVISION=unknown
ARG CREATED=unknown
LABEL org.opencontainers.image.title="wavenexa-web" \
      org.opencontainers.image.description="WaiveNexa AI web application" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}" \
      org.opencontainers.image.created="${CREATED}" \
      org.opencontainers.image.vendor="WaiveNexa AI"
RUN apk add --no-cache tini
COPY --chmod=0755 infrastructure/docker/rootfs/usr/local/bin/secrets-env /usr/local/bin/secrets-env
RUN sed -i 's/\r$//' /usr/local/bin/secrets-env
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    APP_VERSION=${VERSION} \
    SERVICE_NAME=web
WORKDIR /repo
COPY --from=prod-deps /repo/package.json ./
COPY --from=prod-deps /repo/node_modules ./node_modules
COPY --from=build /repo/node_modules/typescript ./node_modules/typescript
COPY --from=prod-deps /repo/packages/ui-components ./packages/ui-components
COPY --from=prod-deps /repo/apps/web/package.json /repo/apps/web/next.config.ts apps/web/
COPY --from=prod-deps /repo/apps/web/node_modules apps/web/node_modules
COPY --from=build --chown=node:node /repo/apps/web/.next apps/web/.next
USER node
WORKDIR /repo/apps/web
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/robots.txt" >/dev/null || exit 1
ENTRYPOINT ["/sbin/tini", "--", "/usr/local/bin/secrets-env"]
# Port comes from the environment (the package's `start` script pins 3000).
CMD ["sh", "-c", "exec node node_modules/next/dist/bin/next start -H \"$HOSTNAME\" -p \"$PORT\""]
