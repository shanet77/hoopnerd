#!/usr/bin/env bash
set -euo pipefail

: "${DEPLOY_HOST:?DEPLOY_HOST is required}"
: "${DEPLOY_USER:?DEPLOY_USER is required}"
: "${DEPLOY_SSH_KEY:?DEPLOY_SSH_KEY is required}"
: "${DEPLOY_PATH:?DEPLOY_PATH is required}"
: "${REGISTRY_URL:?REGISTRY_URL is required}"
: "${REGISTRY_NAMESPACE:?REGISTRY_NAMESPACE is required}"
: "${TARGET_SHA:?TARGET_SHA is required}"
: "${IMAGE_TAG:?IMAGE_TAG is required}"
: "${APP_VERSION:?APP_VERSION is required}"
RUN_SEED="${RUN_SEED:-false}"

remote_script="$(dirname "$0")/deploy-quadlet.sh"
[ -f "${remote_script}" ] || { echo "ERROR: ${remote_script} missing" >&2; exit 1; }

work_dir="$(mktemp -d)"
trap 'rm -rf "${work_dir}"' EXIT
key_file="${work_dir}/id"
deploy_log="${work_dir}/deploy.log"

printf '%s\n' "${DEPLOY_SSH_KEY}" > "${key_file}"
chmod 600 "${key_file}"

ssh_opts=(-i "${key_file}" -o IdentitiesOnly=yes -o BatchMode=yes
          -o ConnectTimeout=30 -o ServerAliveInterval=15 -o ServerAliveCountMax=4)
if [ -n "${DEPLOY_KNOWN_HOSTS:-}" ]; then
  printf '%s\n' "${DEPLOY_KNOWN_HOSTS}" > "${work_dir}/known_hosts"
  ssh_opts+=(-o UserKnownHostsFile="${work_dir}/known_hosts" -o StrictHostKeyChecking=yes)
else
  echo "WARNING: DEPLOY_KNOWN_HOSTS not set; trusting host key on first use" >&2
  ssh_opts+=(-o StrictHostKeyChecking=accept-new)
fi

echo "Deploying version ${APP_VERSION} (${IMAGE_TAG}, run_seed=${RUN_SEED})"

set +e
{
  for v in DEPLOY_PATH TARGET_SHA IMAGE_TAG APP_VERSION REGISTRY_URL REGISTRY_NAMESPACE RUN_SEED; do
    printf 'export %s=%q\n' "${v}" "${!v}"
  done
  cat "${remote_script}"
} | ssh "${ssh_opts[@]}" "${DEPLOY_USER}@${DEPLOY_HOST}" \
    'f="$(mktemp)" || exit 1; cat > "$f"; bash "$f"; rc=$?; rm -f "$f"; exit $rc' \
    >"${deploy_log}" 2>&1
ssh_rc=$?
set -e

cat "${deploy_log}"

if ! grep -q '=== deploy-quadlet starting ===' "${deploy_log}"; then
  echo "=== DEPLOY DID NOT RUN: sentinel line not found in remote output (ssh rc=${ssh_rc}) ===" >&2
  exit 1
fi
if [ "${ssh_rc}" -ne 0 ]; then
  echo "=== DEPLOY FAILED: remote exited with code ${ssh_rc} ===" >&2
  exit "${ssh_rc}"
fi
echo "=== deploy complete ==="
