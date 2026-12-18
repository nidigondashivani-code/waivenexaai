#!/usr/bin/env bash
# Stage: Unit Test. Runs every unit test suite; exits non-zero when any fails.
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"
failures=0
run() { local name="$1"; shift; step "Test: $name"; "$@" || { warn "tests failed: $name"; failures=$((failures + 1)); }; }

run "web" npm run test:web
run "api (unit)" npm run test:unit -w @wavenexa/api
if [[ -d backend/existing-services/devops-service ]]; then
  if [[ -f backend/existing-services/devops-service/package.json ]] && grep -q '"test"' backend/existing-services/devops-service/package.json; then
    run "devops-service" npm --prefix backend/existing-services/devops-service test
  else
    run "devops-service" node --test backend/existing-services/devops-service/test/
  fi
fi

((failures == 0)) || die "${failures} test suite(s) failed"
