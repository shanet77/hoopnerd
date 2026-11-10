#!/usr/bin/env bash
set -euo pipefail

: "${PUBLIC_API_BASE_URL:?PUBLIC_API_BASE_URL is required}"
: "${PUBLIC_WEB_URL:?PUBLIC_WEB_URL is required}"
: "${IMAGE_TAG:?IMAGE_TAG is required}"
ATTEMPTS="${ATTEMPTS:-9}"
INTERVAL="${INTERVAL:-10}"

api="${PUBLIC_API_BASE_URL%/}"
for i in $(seq 1 "${ATTEMPTS}"); do
  served_sha="$(curl -fsS --max-time 15 "${api}/api/version" \
    | sed -n 's/.*"sha":"\([0-9a-f]*\)".*/\1/p' || true)"
  if [ "${served_sha}" = "${IMAGE_TAG}" ] \
    && curl -fsS --max-time 15 -o /dev/null "${api}/health" \
    && curl -fsS --max-time 15 -o /dev/null "${PUBLIC_WEB_URL}"; then
    echo "Public endpoints healthy; API is serving ${served_sha}"
    exit 0
  fi
  echo "Not ready (attempt ${i}/${ATTEMPTS}, API sha='${served_sha:-none}'), waiting ${INTERVAL}s..."
  sleep "${INTERVAL}"
done
echo "Public endpoint verification failed (expected API sha ${IMAGE_TAG})" >&2
exit 1
