#!/usr/bin/env bash
# Stage: Build. Compiles the API and the web app and type-checks the agent services.
# The web build uses placeholder public URLs: production web images are built per environment
# by build-images.sh, because Vite inlines VITE_* values at build time.
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

step "Build API (backend)"
npm run build:auth-api

step "Build web (Vite)"
VITE_API_URL="${NEXT_PUBLIC_API_URL:-http://localhost:8080/api/v1}" \
VITE_SITE_URL="${NEXT_PUBLIC_SITE_URL:-http://localhost:8080}" \
VITE_AUTH_PROVIDER="${NEXT_PUBLIC_AUTH_PROVIDER:-api}" \
VITE_DATA_SOURCE="${NEXT_PUBLIC_DATA_SOURCE:-api}" \
  npm run build:web

step "Type-check agent services"
npm run typecheck:agents
