#!/usr/bin/env bash
set -euo pipefail

: "${IMAGE_BASE:?IMAGE_BASE is required (e.g. registry.example.com/namespace)}"
: "${IMAGE_TAG:?IMAGE_TAG is required}"
: "${VERSION:?VERSION is required}"

cd "$(dirname "$0")/.."

node_version="$(cat .nvmrc)"
: "${node_version:?.nvmrc is empty}"

build_args=(
  --platform linux/amd64
  --build-arg NODE_VERSION="${node_version}"
  --build-arg NEXT_PUBLIC_API_URL="${NEXT_PUBLIC_API_URL:-}"
  --build-arg NEXT_PUBLIC_API_HOST="${NEXT_PUBLIC_API_HOST:-}"
  --build-arg NEXT_PUBLIC_UMAMI_WEBSITE_ID="${NEXT_PUBLIC_UMAMI_WEBSITE_ID:-}"
  --build-arg NEXT_PUBLIC_APP_VERSION="${VERSION}"
  --build-arg APP_VERSION="${VERSION}"
  --build-arg GIT_SHA="${IMAGE_TAG}"
  --build-arg BUILD_TIME="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
)

declare -A image_names=([api]=hoopnerd-api [web]=hoopnerd-web [seed]=hoopnerd-db-seed)
declare -A version_tagged=([api]=1 [web]=1)

refs=()
for target in api web seed; do
  name="${image_names[${target}]}"
  tags=(--tag "${IMAGE_BASE}/${name}:${IMAGE_TAG}")
  refs+=("${IMAGE_BASE}/${name}:${IMAGE_TAG}")
  if [ -n "${version_tagged[${target}]:-}" ]; then
    tags+=(--tag "${IMAGE_BASE}/${name}:${VERSION}")
    refs+=("${IMAGE_BASE}/${name}:${VERSION}")
  fi
  echo "::group::build ${target} (${VERSION}, ${IMAGE_TAG})"
  podman build "${build_args[@]}" --target "${target}" "${tags[@]}" .
  echo "::endgroup::"
done

for ref in "${refs[@]}"; do
  podman push "${ref}"
done
echo "=== pushed api/web/db-seed :${IMAGE_TAG} ==="
