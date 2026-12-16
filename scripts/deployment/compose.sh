#!/usr/bin/env bash
# Runs Docker Compose for one environment with the right files and project name.
#
# Usage: bash scripts/deployment/compose.sh <development|testing|staging|production> <compose args...>
#   bash scripts/deployment/compose.sh development up -d --build
#   bash scripts/deployment/compose.sh production ps
#   GPU=1 bash scripts/deployment/compose.sh production up -d
# Env:
#   GPU=1          add compose.gpu.yaml (NVIDIA GPU for Ollama)
#   DEV_TOOLS=0|1  force compose.dev.yaml off/on (default: on for development; publishes db/cache on localhost)
#   TLS=0|1        force compose.tls.yaml off/on (default: on for staging and production)
#   IMAGE_TAG      image tag to run (default from the env file, else "latest")
#   IMAGE_REGISTRY registry/namespace of prebuilt images
source "$(dirname "${BASH_SOURCE[0]}")/../ci/common.sh"
[[ $# -ge 1 ]] || die "usage: $0 <environment> <compose args...>"
env="$1"; shift
valid_env "$env"
require_cmd docker

env_file="${COMPOSE_DIR}/env/${env}.env"
[[ -f "$env_file" ]] || die "missing $env_file"

files=(-f "${COMPOSE_DIR}/compose.yaml")
tls="${TLS:-}"
if [[ -z "$tls" ]]; then [[ "$env" == staging || "$env" == production ]] && tls=1 || tls=0; fi
[[ "$tls" == 1 ]] && files+=(-f "${COMPOSE_DIR}/compose.tls.yaml")
[[ "${GPU:-0}" == 1 ]] && files+=(-f "${COMPOSE_DIR}/compose.gpu.yaml")
dev_tools="${DEV_TOOLS:-}"
if [[ -z "$dev_tools" ]]; then [[ "$env" == development ]] && dev_tools=1 || dev_tools=0; fi
[[ "$dev_tools" == 1 ]] && files+=(-f "${COMPOSE_DIR}/compose.dev.yaml")

secrets_dir="${COMPOSE_DIR}/secrets/${env}"
if [[ ! -d "$secrets_dir" ]]; then
  warn "no secrets for '${env}' yet: run bash scripts/deployment/generate-secrets.sh ${env}"
fi

export APP_ENV="$env"
exec docker compose --project-name "wavenexa-${env}" --env-file "$env_file" "${files[@]}" "$@"
