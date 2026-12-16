# syntax=docker/dockerfile:1.7
# WaiveNexa AI — nginx gateway image, two roles selected by NGX_ROLE:
#   gateway     public entry point: TLS (Compose), rate limiting, routing to web / api / api-voice / devops
#   ai-gateway  internal: the only path from the backend to the model servers (Ollama/Qwen, future LLMs)
#   docker build -f infrastructure/docker/gateway.Dockerfile -t wavenexa/gateway .
# Requires nginx >= 1.27.3 (runtime DNS re-resolution of upstreams: `server … resolve`).

ARG NGINX_IMAGE=nginxinc/nginx-unprivileged:1.28-alpine

FROM ${NGINX_IMAGE}
ARG VERSION=dev
ARG REVISION=unknown
ARG CREATED=unknown
LABEL org.opencontainers.image.title="wavenexa-gateway" \
      org.opencontainers.image.description="WaiveNexa AI API gateway and AI gateway (nginx)" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}" \
      org.opencontainers.image.created="${CREATED}" \
      org.opencontainers.image.vendor="WaiveNexa AI"

USER root
RUN rm -f /etc/nginx/conf.d/default.conf
COPY infrastructure/nginx/nginx.conf /etc/nginx/nginx.conf
COPY infrastructure/nginx/snippets/ /etc/nginx/snippets/
COPY infrastructure/nginx/templates/ /etc/nginx/wavenexa/templates/
COPY infrastructure/nginx/listen/ /etc/nginx/wavenexa/listen/
COPY --chmod=0755 infrastructure/nginx/docker-entrypoint.d/15-wavenexa-render.sh /docker-entrypoint.d/15-wavenexa-render.sh
RUN find /etc/nginx /docker-entrypoint.d -type f -exec sed -i 's/\r$//' {} +
USER 101

# Defaults: Compose service names and conservative limits. Every value is overridable at runtime.
ENV NGX_ROLE=gateway \
    NGX_PORT=8080 \
    NGX_TLS_MODE=http \
    NGX_TLS_PORT=8443 \
    NGX_TLS_CERT=/etc/nginx/tls/tls.crt \
    NGX_TLS_KEY=/etc/nginx/tls/tls.key \
    NGX_SERVER_NAME=_ \
    NGX_RESOLVER=127.0.0.11 \
    NGX_TRUSTED_PROXY_CIDR=127.0.0.1/32 \
    NGX_WEB_HOST=web \
    NGX_WEB_PORT=3000 \
    NGX_API_HOST=api \
    NGX_API_PORT=4000 \
    NGX_VOICE_HOST=api-voice \
    NGX_VOICE_PORT=4000 \
    NGX_DEVOPS_HOST=devops-service \
    NGX_DEVOPS_PORT=4300 \
    NGX_DEVOPS_ALLOW_CIDR=0.0.0.0/0 \
    NGX_OLLAMA_HOST=ollama-qwen \
    NGX_OLLAMA_PORT=11434 \
    NGX_RATE_LIMIT_API=20 \
    NGX_RATE_LIMIT_WEB=50 \
    NGX_RATE_LIMIT_AUTH=30 \
    NGX_RATE_LIMIT_AI=30 \
    NGX_RATE_LIMIT_BURST=40 \
    NGX_MAX_CONN_PER_IP=100 \
    NGX_MAX_BODY_SIZE=110m \
    NGX_PROXY_TIMEOUT=60s \
    NGX_STREAM_TIMEOUT=600s \
    NGX_AI_MAX_INFLIGHT=32 \
    APP_VERSION=${VERSION}

EXPOSE 8080 8443
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${NGX_PORT}/healthz" >/dev/null || exit 1
