#!/usr/bin/env bash
# Scans built images for vulnerabilities (part of Security Scan after Build Containers).
# Env: TRIVY_SEVERITY (default HIGH,CRITICAL), SECURITY_REPORT_DIR, SECURITY_SOFT_FAIL
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"
TRIVY_SEVERITY="${TRIVY_SEVERITY:-HIGH,CRITICAL}"
REPORT_DIR="${SECURITY_REPORT_DIR:-reports/security}"
TRIVY_IMAGE="${TRIVY_IMAGE:-aquasec/trivy:0.67.2}"
mkdir -p "$REPORT_DIR"
selected=("$@")
((${#selected[@]})) || mapfile -t selected < <(image_names)
failures=0
for name in "${selected[@]}"; do
  ref="$(image_ref "$name")"
  step "Scan $ref"
  if has_cmd trivy; then
    trivy image --severity "$TRIVY_SEVERITY" --ignore-unfixed --exit-code 1 --output "$REPORT_DIR/trivy-image-${name}.txt" "$ref" || failures=$((failures + 1))
  elif docker_available; then
    docker run --rm -v /var/run/docker.sock:/var/run/docker.sock -v "$REPO_ROOT/$REPORT_DIR:/out" "$TRIVY_IMAGE" \
      image --severity "$TRIVY_SEVERITY" --ignore-unfixed --exit-code 1 --output "/out/trivy-image-${name}.txt" "$ref" || failures=$((failures + 1))
  else
    die "trivy is not installed and no Docker daemon is available"
  fi
done
if ((failures > 0)); then
  [[ "${SECURITY_SOFT_FAIL:-0}" == 1 ]] && { warn "${failures} image(s) with ${TRIVY_SEVERITY} findings (soft fail)"; exit 0; }
  die "${failures} image(s) with ${TRIVY_SEVERITY} vulnerabilities (reports in $REPORT_DIR)"
fi
