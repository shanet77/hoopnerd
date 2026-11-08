#!/usr/bin/env bash
set -euo pipefail

# =============================================================================
# deploy-quadlet.sh — Deploy HoopNerd via Podman Quadlets
#
# Runs on the target VPS (CI streams it over SSH; can also be run by hand).
#
# Environment variables:
#   DEPLOY_PATH            Path to cloned repo on VPS            (required)
#   IMAGE_TAG              Commit SHA the images are tagged with (required)
#   REGISTRY_URL           Container registry URL                (required)
#   REGISTRY_NAMESPACE     Registry project namespace            (required)
#   APP_VERSION            Semver version string                 (optional)
#   TARGET_SHA             Commit to sync the repo to            (default IMAGE_TAG)
#   REGISTRY_USERNAME      Registry login user                   (optional*)
#   REGISTRY_PASSWORD      Registry password                     (optional*)
#   REGISTRY_PASSWORD_B64  Base64 registry password (alt. to the above)
#   RUN_SEED               "true" forces the db seed to run      (optional)
#
#   * If no credentials are given, the existing `podman login` session of the
#     deploy user is used (recommended: log in once with a read-only token).
#
# The db seed runs only when RUN_SEED=true, on first deploy, or when
# datasets/, packages/database/ or the seed quadlet changed since the last
# deploy. Postgres is only restarted when its quadlet files changed.
# If the new API doesn't become healthy, the previous images are restored.
# =============================================================================

echo "=== deploy-quadlet starting ==="
echo "user=$(whoami) host=$(hostname) ts=$(date -u +%Y-%m-%dT%H:%M:%SZ) pid=$$"
echo "image_tag=${IMAGE_TAG:-UNSET} app_version=${APP_VERSION:-unknown}"

DEPLOY_TARGET_PATH="${DEPLOY_PATH:-}"
: "${DEPLOY_TARGET_PATH:?DEPLOY_PATH is required}"
: "${IMAGE_TAG:?IMAGE_TAG is required}"
: "${REGISTRY_URL:?REGISTRY_URL is required}"
: "${REGISTRY_NAMESPACE:?REGISTRY_NAMESPACE is required}"
RUN_SEED="${RUN_SEED:-false}"

command -v podman &>/dev/null || { echo "ERROR: podman not found on PATH" >&2; exit 1; }
echo "podman version: $(podman --version)"

cd "${DEPLOY_TARGET_PATH}"

# --- serialize deploys -------------------------------------------------------
LOCK_FILE="${XDG_RUNTIME_DIR:-/tmp}/hoopnerd-deploy.lock"
exec 9>"${LOCK_FILE}"
if ! flock -w 600 9; then
  echo "ERROR: another deploy has held ${LOCK_FILE} for 10 minutes" >&2
  exit 1
fi

# --- sync repo (quadlets + datasets) to the deployed commit ------------------
PREV_SHA="$(git rev-parse --verify -q HEAD || true)"
SYNC_REF="${TARGET_SHA:-${IMAGE_TAG}}"
git fetch --all --prune --tags --force
git clean -fd -- quadlet deploy-quadlet.sh setup-dev-quadlet.sh scripts/deploy-quadlet.sh scripts/setup-dev-quadlet.sh
git checkout --detach "${SYNC_REF}"
NEW_SHA="$(git rev-parse HEAD)"
echo "Deploying commit: ${NEW_SHA} (previous: ${PREV_SHA:-none})"

# changed_since_prev <paths...>: true if any path differs between the previous
# and new commit, or if there is no usable previous commit.
changed_since_prev() {
  [ -n "${PREV_SHA}" ] || return 0
  git cat-file -e "${PREV_SHA}^{commit}" 2>/dev/null || return 0
  ! git diff --quiet "${PREV_SHA}" "${NEW_SHA}" -- "$@"
}

# --- ensure podman networks exist --------------------------------------------
podman network exists hoopnerd-edge || podman network create hoopnerd-edge
podman network exists hoopnerd-internal || podman network create --internal hoopnerd-internal

# --- registry login (optional) -----------------------------------------------
REGISTRY_HOST="${REGISTRY_URL#https://}"
REGISTRY_HOST="${REGISTRY_HOST#http://}"
REGISTRY_HOST="${REGISTRY_HOST%%/*}"

if [ -z "${REGISTRY_PASSWORD:-}" ] && [ -n "${REGISTRY_PASSWORD_B64:-}" ]; then
  REGISTRY_PASSWORD="$(printf '%s' "${REGISTRY_PASSWORD_B64}" | base64 -d)"
fi
if [ -n "${REGISTRY_USERNAME:-}" ] && [ -n "${REGISTRY_PASSWORD:-}" ]; then
  echo "Logging into ${REGISTRY_HOST}..."
  printf '%s' "${REGISTRY_PASSWORD}" | podman login "${REGISTRY_HOST}" -u "${REGISTRY_USERNAME}" --password-stdin \
    || { echo "ERROR: Registry login failed" >&2; exit 1; }
else
  echo "No registry credentials supplied; using existing podman login for ${REGISTRY_HOST}"
fi
unset REGISTRY_PASSWORD REGISTRY_PASSWORD_B64

# --- pull images -------------------------------------------------------------
IMAGE_PREFIX="${REGISTRY_HOST}/${REGISTRY_NAMESPACE}"
API_IMAGE_SHA="${IMAGE_PREFIX}/hoopnerd-api:${IMAGE_TAG}"
WEB_IMAGE_SHA="${IMAGE_PREFIX}/hoopnerd-web:${IMAGE_TAG}"
SEED_IMAGE_SHA="${IMAGE_PREFIX}/hoopnerd-db-seed:${IMAGE_TAG}"
API_IMAGE_LOCAL="localhost/hoopnerd-api:main-latest"
WEB_IMAGE_LOCAL="localhost/hoopnerd-web:main-latest"
SEED_IMAGE_LOCAL="localhost/hoopnerd-db-seed:local"

echo "Pulling images for ${IMAGE_TAG}..."
podman pull -q "${API_IMAGE_SHA}"
podman pull -q "${WEB_IMAGE_SHA}"

API_IMAGE_ID="$(podman image inspect "${API_IMAGE_SHA}" --format '{{.Id}}')"
WEB_IMAGE_ID="$(podman image inspect "${WEB_IMAGE_SHA}" --format '{{.Id}}')"
PREV_API_IMAGE_ID="$(podman image inspect "${API_IMAGE_LOCAL}" --format '{{.Id}}' 2>/dev/null || true)"
PREV_WEB_IMAGE_ID="$(podman image inspect "${WEB_IMAGE_LOCAL}" --format '{{.Id}}' 2>/dev/null || true)"
echo "API image: ${API_IMAGE_ID} (previous: ${PREV_API_IMAGE_ID:-none})"
echo "WEB image: ${WEB_IMAGE_ID} (previous: ${PREV_WEB_IMAGE_ID:-none})"

# --- install quadlet unit files ----------------------------------------------
QUADLET_DIR="${HOME}/.config/containers/systemd"
mkdir -p "${QUADLET_DIR}"
for quadlet_file in quadlet/prod/*.container quadlet/prod/*.volume; do
  [ -f "${quadlet_file}" ] || continue
  unit_name="$(basename "${quadlet_file}")"
  target="${QUADLET_DIR}/${unit_name}"
  src="${DEPLOY_TARGET_PATH}/${quadlet_file}"
  if [ -L "${target}" ] && [ "$(readlink "${target}")" = "${src}" ]; then
    continue
  fi
  rm -f "${target}"
  ln -s "${src}" "${target}"
  echo "  linked ${unit_name}"
done
systemctl --user daemon-reload

# --- postgres: start if needed, restart only if its definition changed -------
if changed_since_prev quadlet/prod/hoopnerd-postgres.container quadlet/prod/hoopnerd-postgres-data.volume \
   && systemctl --user is-active --quiet hoopnerd-postgres.service; then
  echo "Postgres quadlet changed; restarting postgres"
  systemctl --user restart hoopnerd-postgres.service
else
  systemctl --user start hoopnerd-postgres.service
fi

echo "Waiting for postgres to be healthy..."
for i in $(seq 1 30); do
  if pg_out="$(podman exec hoopnerd-postgres pg_isready -U hoopnerd -d hoopnerd 2>&1)"; then
    echo "Postgres healthy"
    break
  fi
  if [ "${i}" = 30 ]; then
    echo "ERROR: postgres not healthy after 60s; app left untouched" >&2
    echo "  last pg_isready output: ${pg_out}" >&2
    systemctl --user status hoopnerd-postgres.service --no-pager --lines=20 >&2 || true
    exit 1
  fi
  sleep 2
done

# --- database seed (only when needed) ----------------------------------------
if [ "${RUN_SEED}" = "true" ] \
   || changed_since_prev datasets packages/database quadlet/prod/hoopnerd-db-seed.container; then
  echo "Running database seed (forced=${RUN_SEED})..."
  if podman pull -q "${SEED_IMAGE_SHA}"; then
    podman tag "${SEED_IMAGE_SHA}" "${SEED_IMAGE_LOCAL}"
  else
    # Builds made before the seed image was published to the registry.
    echo "Seed image not in registry; building it locally"
    podman build --file packages/database/Dockerfile.seed --tag "${SEED_IMAGE_LOCAL}" .
  fi
  if ! systemctl --user start hoopnerd-db-seed.service; then
    echo "ERROR: database seed failed; app left on the previous release" >&2
    journalctl --user -u hoopnerd-db-seed.service -n 60 --no-pager >&2 || true
    exit 1
  fi
  echo "Database seed completed"
else
  echo "Seed inputs unchanged since ${PREV_SHA:0:12}; skipping seed"
fi

# --- switch app to the new images --------------------------------------------
podman tag "${API_IMAGE_SHA}" "${API_IMAGE_LOCAL}"
podman tag "${WEB_IMAGE_SHA}" "${WEB_IMAGE_LOCAL}"

# Fails if the container isn't running the expected image, or if the API
# doesn't pass its healthcheck within ~90s.
verify_release() {
  local expected_api="$1" expected_web="$2" name expected running
  for pair in "hoopnerd-api:${expected_api}" "hoopnerd-web:${expected_web}"; do
    name="${pair%%:*}"; expected="${pair#*:}"
    running="$(podman container inspect "${name}" --format '{{.Image}}' 2>/dev/null || true)"
    if [ "${running}" != "${expected}" ]; then
      echo "ERROR: ${name} is running image '${running:-<none>}', expected ${expected}" >&2
      return 1
    fi
    echo "OK: ${name} is running ${expected}"
  done
  echo "Waiting for API healthcheck..."
  for _ in $(seq 1 45); do
    if podman healthcheck run hoopnerd-api >/dev/null 2>&1; then
      echo "OK: hoopnerd-api healthy"
      return 0
    fi
    sleep 2
  done
  echo "ERROR: hoopnerd-api did not become healthy within 90s" >&2
  journalctl --user -u hoopnerd-api.service -n 40 --no-pager >&2 || true
  return 1
}

echo "Restarting application services..."
# web Requires= api, so restarting both together keeps ordering intact.
if systemctl --user restart hoopnerd-api.service hoopnerd-web.service && verify_release "${API_IMAGE_ID}" "${WEB_IMAGE_ID}"; then
  :
else
  echo "=== DEPLOY VERIFICATION FAILED ===" >&2
  podman ps -a --filter name=hoopnerd >&2 || true
  if [ -n "${PREV_API_IMAGE_ID}" ] && [ -n "${PREV_WEB_IMAGE_ID}" ]; then
    echo "Rolling back to previous images..." >&2
    podman tag "${PREV_API_IMAGE_ID}" "${API_IMAGE_LOCAL}"
    podman tag "${PREV_WEB_IMAGE_ID}" "${WEB_IMAGE_LOCAL}"
    if systemctl --user restart hoopnerd-api.service hoopnerd-web.service \
       && verify_release "${PREV_API_IMAGE_ID}" "${PREV_WEB_IMAGE_ID}"; then
      echo "Rollback succeeded; previous release is serving" >&2
    else
      echo "ERROR: ROLLBACK ALSO FAILED; manual intervention needed" >&2
    fi
  fi
  exit 1
fi

echo ""
echo "=== deploy-quadlet complete ==="
systemctl --user status hoopnerd-postgres.service hoopnerd-api.service hoopnerd-web.service --no-pager --lines=0 || true
podman ps --filter name=hoopnerd

# Keep the current and a few recent images; drop anything older than 2 weeks.
podman image prune -af --filter "until=336h" >/dev/null 2>&1 || true
