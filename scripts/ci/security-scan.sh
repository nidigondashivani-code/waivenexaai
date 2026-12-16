#!/usr/bin/env bash
# Stage: Security Scan. Dependency audit, secret detection, filesystem vulnerability scan,
# infrastructure-as-code misconfiguration scan and an SBOM.
# Uses installed binaries when present, otherwise the official containers (needs a Docker daemon).
#
# Env:
#   TRIVY_SEVERITY      severities that fail the build (default HIGH,CRITICAL)
#   NPM_AUDIT_LEVEL     npm audit threshold (default high)
#   SECURITY_REPORT_DIR where reports and the SBOM go (default reports/security)
#   SECURITY_SOFT_FAIL  1 = report findings without failing (e.g. nightly trend runs)
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

TRIVY_SEVERITY="${TRIVY_SEVERITY:-HIGH,CRITICAL}"
NPM_AUDIT_LEVEL="${NPM_AUDIT_LEVEL:-high}"
REPORT_DIR="${SECURITY_REPORT_DIR:-reports/security}"
TRIVY_IMAGE="${TRIVY_IMAGE:-aquasec/trivy:0.67.2}"
GITLEAKS_IMAGE="${GITLEAKS_IMAGE:-zricethezav/gitleaks:v8.28.0}"
mkdir -p "$REPORT_DIR"
failures=0
fail() { warn "$1"; failures=$((failures + 1)); }

trivy() {
  if has_cmd trivy; then command trivy "$@"
  elif docker_available; then
    docker run --rm -v "$REPO_ROOT:/src" -w /src -v "${HOME}/.cache/trivy:/root/.cache/trivy" "$TRIVY_IMAGE" "$@"
  else return 127; fi
}
gitleaks() {
  if has_cmd gitleaks; then command gitleaks "$@"
  elif docker_available; then docker run --rm -v "$REPO_ROOT:/src" -w /src "$GITLEAKS_IMAGE" "$@"
  else return 127; fi
}

step "npm audit (production dependencies, level ${NPM_AUDIT_LEVEL})"
npm audit --omit=dev --audit-level="$NPM_AUDIT_LEVEL" || fail "npm audit found ${NPM_AUDIT_LEVEL}+ vulnerabilities"

step "Secret detection (gitleaks)"
rc=0; gitleaks dir . --redact --no-banner --report-format sarif --report-path "$REPORT_DIR/gitleaks.sarif" || rc=$?
case $rc in 0) ;; 127) warn "gitleaks unavailable: skipped" ;; *) fail "gitleaks found secrets" ;; esac

step "Vulnerability scan of the repository (trivy fs, ${TRIVY_SEVERITY})"
rc=0; trivy fs --scanners vuln --severity "$TRIVY_SEVERITY" --exit-code 1 --ignore-unfixed \
  --skip-dirs node_modules --format table --output "$REPORT_DIR/trivy-fs.txt" . || rc=$?
case $rc in 0) ;; 127) warn "trivy unavailable: skipped" ;; *) fail "trivy fs found ${TRIVY_SEVERITY} vulnerabilities (see $REPORT_DIR/trivy-fs.txt)" ;; esac

step "Infrastructure misconfiguration scan (Dockerfiles, Compose, Kubernetes)"
rc=0; trivy config --severity "$TRIVY_SEVERITY" --exit-code 1 --format table --output "$REPORT_DIR/trivy-config.txt" infrastructure || rc=$?
case $rc in 0) ;; 127) warn "trivy unavailable: skipped" ;; *) fail "trivy config found ${TRIVY_SEVERITY} misconfigurations (see $REPORT_DIR/trivy-config.txt)" ;; esac

step "SBOM (CycloneDX)"
rc=0; trivy fs --format cyclonedx --output "$REPORT_DIR/sbom.cdx.json" . || rc=$?
((rc == 0)) || warn "SBOM not generated"

if ((failures > 0)); then
  [[ "${SECURITY_SOFT_FAIL:-0}" == 1 ]] && { warn "security scan: ${failures} finding group(s) (soft fail)"; exit 0; }
  die "security scan: ${failures} check(s) failed"
fi
log "security scan passed; reports in $REPORT_DIR"
