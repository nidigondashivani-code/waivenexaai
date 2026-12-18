# syntax=docker/dockerfile:1.7
# WaiveNexa AI — DevOps control plane (devops-service) and health monitor. Build from the repository root:
#   docker build -f infrastructure/docker/devops-service.Dockerfile -t wavenexa/devops-service .
# Modes (same image):
#   API             : default CMD            → port ${PORT:-4300}
#   health monitor  : command `health-monitor` → port ${HEALTH_MONITOR_PORT:-4310}
# Zero runtime dependencies: Node runs the TypeScript sources directly (type stripping), so there is no
# npm install and no node_modules in the image.

ARG NODE_VERSION=24-alpine

FROM node:${NODE_VERSION}
LABEL org.opencontainers.image.title="wavenexa-devops-service" \
      org.opencontainers.image.description="WaiveNexa AI DevOps control-plane API and health monitor"

ENV NODE_ENV=production \
    PORT=4300 \
    HEALTH_MONITOR_PORT=4310 \
    NODE_OPTIONS="--disable-warning=ExperimentalWarning"

WORKDIR /app
# Exports VAR from VAR_FILE (Docker/Kubernetes secret files) before exec'ing the command.
COPY --chmod=0755 infrastructure/docker/rootfs/usr/local/bin/secrets-env /usr/local/bin/secrets-env
COPY backend/existing-services/devops-service/package.json backend/existing-services/devops-service/tsconfig.json ./
COPY backend/existing-services/devops-service/src ./src
RUN printf '#!/bin/sh\nexec node /app/src/health-monitor.ts "$@"\n' > /usr/local/bin/health-monitor \
 && chmod 0755 /usr/local/bin/health-monitor \
 && chmod -R a-w /app

# Unprivileged; the root filesystem can be mounted read-only (the service writes nothing to disk).
USER node
EXPOSE 4300 4310

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "/app/src/healthcheck.ts"]

ENTRYPOINT ["/usr/local/bin/secrets-env"]
CMD ["node", "/app/src/main.ts"]
