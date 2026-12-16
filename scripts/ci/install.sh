#!/usr/bin/env bash
# Stage: Install. Reproducible dependency install from package-lock.json.
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"
step "Install dependencies"
require_cmd node
require_cmd npm
log "node $(node -v), npm $(npm -v)"
npm ci --no-audit --no-fund
