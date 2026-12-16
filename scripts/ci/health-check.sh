#!/usr/bin/env bash
# Stage: Health Check. Thin wrapper so every CI system calls the same entry point.
# Usage: bash scripts/ci/health-check.sh [base-url]   (see bash scripts/deployment/health-check.sh for env)
exec bash "$(dirname "${BASH_SOURCE[0]}")/../deployment/health-check.sh" "$@"
