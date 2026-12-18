# syntax=docker/dockerfile:1.7
# Build the Vite SPA with the existing public Compose and CI build arguments.
ARG NODE_IMAGE=node:24-alpine
ARG NGINX_IMAGE=nginxinc/nginx-unprivileged:1.28-alpine
FROM ${NODE_IMAGE} AS build
WORKDIR /repo
ARG NEXT_PUBLIC_API_URL=/api/v1
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_AUTH_PROVIDER=api
ARG NEXT_PUBLIC_DATA_SOURCE=api
ENV VITE_API_URL=${NEXT_PUBLIC_API_URL} VITE_SITE_URL=${NEXT_PUBLIC_SITE_URL} VITE_AUTH_PROVIDER=${NEXT_PUBLIC_AUTH_PROVIDER} VITE_DATA_SOURCE=${NEXT_PUBLIC_DATA_SOURCE}
COPY . .
RUN --mount=type=cache,target=/root/.npm npm ci --workspace @wavenexa/web --workspace @wavenexa/ui --include-workspace-root --no-audit --no-fund && npm run build -w @wavenexa/web

FROM ${NGINX_IMAGE} AS runtime
ARG VERSION=dev
ARG REVISION=unknown
ARG CREATED=unknown
LABEL org.opencontainers.image.title="wavenexa-web" \
      org.opencontainers.image.description="WaiveNexa AI web application" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}" \
      org.opencontainers.image.created="${CREATED}" \
      org.opencontainers.image.vendor="WaiveNexa AI"
COPY --from=build /repo/frontend/dist/ /usr/share/nginx/html/
COPY infrastructure/nginx/web.conf /etc/nginx/conf.d/default.conf
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 CMD wget -qO- http://127.0.0.1:3000/robots.txt >/dev/null || exit 1
