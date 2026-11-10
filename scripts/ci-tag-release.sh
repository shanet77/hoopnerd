#!/usr/bin/env bash
set -euo pipefail

: "${FORGEJO_API_URL:?FORGEJO_API_URL is required (e.g. https://git.example.com/api/v1)}"
: "${REPOSITORY:?REPOSITORY is required (owner/name)}"
: "${TOKEN:?TOKEN is required}"
: "${APP_VERSION:?APP_VERSION is required}"
: "${TARGET_SHA:?TARGET_SHA is required}"

tag="v${APP_VERSION}"
tags_url="${FORGEJO_API_URL%/}/repos/${REPOSITORY}/tags"
auth=(-H "Authorization: token ${TOKEN}")

status="$(curl -sS -o /dev/null -w '%{http_code}' "${auth[@]}" "${tags_url}/${tag}")"
if [ "${status}" = 200 ]; then
  echo "Tag ${tag} already exists, skipping"
  exit 0
fi

curl -fsS "${auth[@]}" -H 'Content-Type: application/json' \
  -d "{\"tag_name\":\"${tag}\",\"target\":\"${TARGET_SHA}\"}" \
  "${tags_url}" >/dev/null
echo "Created tag ${tag} -> ${TARGET_SHA}"
