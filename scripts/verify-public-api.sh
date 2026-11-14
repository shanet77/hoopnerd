#!/usr/bin/env bash
#
# Post-deploy smoke test for the HoopNerd public API (v1).
#
# Usage:
#   scripts/verify-public-api.sh [BASE_URL]
#
#   BASE_URL   defaults to $PUBLIC_API_BASE_URL or https://api.hoopnerd.xyz
#
# Checks success shapes, the 400/404 error contract, and response headers.
# It never exhausts the rate-limit budget: the 429 check is an ad-hoc, local
# procedure documented in docs/public-api-verification.md and must not run in
# the deploy pipeline.
#
# Exits non-zero if any check fails.
set -euo pipefail

BASE_URL="${PUBLIC_API_BASE_URL:-https://api.hoopnerd.xyz}"

usage() {
  cat <<'EOF'
Usage: scripts/verify-public-api.sh [BASE_URL]

  BASE_URL   defaults to $PUBLIC_API_BASE_URL or https://api.hoopnerd.xyz
  -h, --help show this message
EOF
}

for arg in "$@"; do
  case "$arg" in
    -h | --help)
      usage
      exit 0
      ;;
    --*)
      echo "Unknown option: $arg" >&2
      usage >&2
      exit 2
      ;;
    *) BASE_URL="$arg" ;;
  esac
done
BASE_URL="${BASE_URL%/}"

if [ -t 1 ]; then
  GREEN=$'\033[32m'
  RED=$'\033[31m'
  RESET=$'\033[0m'
else
  GREEN=""
  RED=""
  RESET=""
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

PASSES=0
FAILURES=0

ok() {
  PASSES=$((PASSES + 1))
  printf '  %sPASS%s %s\n' "$GREEN" "$RESET" "$1"
}

bad() {
  FAILURES=$((FAILURES + 1))
  printf '  %sFAIL%s %s\n' "$RED" "$RESET" "$1"
}

section() {
  printf '\n== %s ==\n' "$1"
}

req() {
  local method="$1" path="$2"
  shift 2
  curl -sS --max-time 15 -X "$method" \
    -o "$TMP/body" -D "$TMP/headers" -w '%{http_code}' \
    "$@" "$BASE_URL$path"
}

header_value() {
  {
    grep -i "^$1:" "$TMP/headers" 2>/dev/null || true
  } | tail -1 | sed -E 's/^[^:]+:[[:space:]]*//' | tr -d '\r'
}

json_eval() {
  node -e '
    const fs = require("fs");
    const [file, path] = process.argv.slice(1);
    let value;
    try {
      value = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
      process.stdout.write("undefined");
      process.exit(0);
    }
    for (const key of path.split(".")) {
      if (value === null || typeof value !== "object") {
        value = undefined;
        break;
      }
      value = value[key];
    }
    process.stdout.write(value === undefined ? "undefined" : JSON.stringify(value));
  ' "$TMP/body" "$1"
}

json_scalar() {
  json_eval "$1" | sed -E 's/^"(.*)"$/\1/'
}

check_status() {
  local label="$1" expected="$2" actual="$3"
  if [ "$expected" = "$actual" ]; then
    ok "$label [HTTP $actual]"
  else
    bad "$label [expected HTTP $expected, got $actual: $(head -c 200 "$TMP/body")]"
  fi
}

check_key() {
  local label="$1" path="$2"
  if [ "$(json_eval "$path")" != "undefined" ]; then
    ok "$label [$path present]"
  else
    bad "$label [$path missing in: $(head -c 200 "$TMP/body")]"
  fi
}

check_json_eq() {
  local label="$1" path="$2" expected="$3"
  local actual
  actual="$(json_eval "$path")"
  if [ "$actual" = "$expected" ]; then
    ok "$label [$path == $expected]"
  else
    bad "$label [$path expected $expected, got $actual]"
  fi
}

check_header_eq() {
  local label="$1" name="$2" expected="$3"
  local actual
  actual="$(header_value "$name")"
  if [ "$actual" = "$expected" ]; then
    ok "$label [$name: $actual]"
  else
    bad "$label [$name expected '$expected', got '$actual']"
  fi
}

echo "Smoke testing $BASE_URL"

if ! curl -sS --max-time 15 -o /dev/null "$BASE_URL/health"; then
  echo "ERROR: cannot reach $BASE_URL/health" >&2
  exit 2
fi

section "Health"
code="$(req GET /health)"
check_status "GET /health" 200 "$code"

code="$(req GET /api/version)"
check_status "GET /api/version" 200 "$code"

section "Dataset meta"
code="$(req GET /api/v1/meta)"
check_status "GET /api/v1/meta" 200 "$code"
check_key "meta version" "data.datasetVersion"
check_key "meta counts" "data.counts.players"

section "Discover fixtures"
code="$(req GET /api/v1/seasons)"
check_status "GET /api/v1/seasons" 200 "$code"
check_key "seasons payload" "data.0.seasonLabel"
SEASON="$(json_scalar data.0.seasonYear)"

code="$(req GET /api/v1/teams)"
check_status "GET /api/v1/teams" 200 "$code"
check_key "teams payload" "data.0"
TEAM_ABBR="$(json_scalar data.0.abbreviation)"

code="$(req GET '/api/v1/players/search?q=a&limit=1')"
check_status "GET /api/v1/players/search?q=a&limit=1" 200 "$code"
check_key "search payload" "data.0"
PLAYER_ID="$(json_scalar data.0.id)"
PLAYER_SLUG="$(json_scalar data.0.slug)"

if [ -z "$SEASON" ] || [ -z "$TEAM_ABBR" ] || [ -z "$PLAYER_ID" ] || [ -z "$PLAYER_SLUG" ]; then
  echo "ERROR: could not discover fixtures (season='$SEASON' team='$TEAM_ABBR' player='$PLAYER_ID' slug='$PLAYER_SLUG')" >&2
  exit 1
fi
echo "  fixtures: season=$SEASON team=$TEAM_ABBR player=$PLAYER_ID slug=$PLAYER_SLUG"

section "Success shapes (200)"
code="$(req GET "/api/v1/players/search?q=jam&limit=5")"
check_status "GET player search" 200 "$code"
check_key "search data" "data.0"

code="$(req GET "/api/v1/players/search?team=$TEAM_ABBR&season=$SEASON&limit=5")"
check_status "GET player search, filters only" 200 "$code"
check_key "filtered search data" "data"

code="$(req GET "/api/v1/players/$PLAYER_ID")"
check_status "GET player detail" 200 "$code"
check_key "player rosters" "data.rosters"

code="$(req GET "/api/v1/players/$PLAYER_SLUG")"
check_status "GET player detail by slug" 200 "$code"
check_json_eq "slug resolves to the same player" "data.id" "$PLAYER_ID"

code="$(req GET "/api/v1/teams/$TEAM_ABBR/roster?season=$SEASON")"
check_status "GET team roster" 200 "$code"
check_key "roster team" "data.team"
check_key "roster players" "data.players"

code="$(req GET "/api/v1/teams/$TEAM_ABBR/roster?season=1900")"
check_status "GET team roster, empty season" 200 "$code"
check_json_eq "empty roster players" "data.players" "[]"

section "Validation (400)"
while IFS= read -r path; do
  [ -z "$path" ] && continue
  code="$(req GET "$path")"
  check_status "GET $path" 400 "$code"
  check_json_eq "  error code" "error.code" '"INVALID_REQUEST"'
done <<EOF
/api/v1/players/search
/api/v1/players/search?q=
/api/v1/players/search?q=jam&limit=0
/api/v1/players/search?q=jam&limit=51
/api/v1/players/search?q=jam&limit=abc
/api/v1/players/search?q=jam&team=LA
/api/v1/players/search?q=jam&active=yes
/api/v1/players/search?q=jam&season=$SEASON&seasonMin=$SEASON&seasonMax=$SEASON
/api/v1/players/abc_def
/api/v1/players/0
/api/v1/teams/LA/roster?season=$SEASON
/api/v1/teams/$TEAM_ABBR/roster
/api/v1/teams/$TEAM_ABBR/roster?season=24
/api/v1/teams/$TEAM_ABBR/roster?season=abcd
EOF

section "Not found (404)"
code="$(req GET "/api/v1/players/999999999")"
check_status "GET unknown player" 404 "$code"
check_json_eq "  error code" "error.code" '"PLAYER_NOT_FOUND"'

code="$(req GET "/api/v1/players/no-such-player-zz")"
check_status "GET unknown player slug" 404 "$code"
check_json_eq "  error code" "error.code" '"PLAYER_NOT_FOUND"'

code="$(req GET "/api/v1/teams/ZZZ/roster?season=$SEASON")"
check_status "GET unknown team roster" 404 "$code"
check_json_eq "  error code" "error.code" '"TEAM_NOT_FOUND"'

section "Headers"
code="$(req GET /api/v1/teams)"
check_header_eq "success is cacheable" "cache-control" "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400"

ETAG="$(header_value etag)"
if [ -n "$ETAG" ]; then
  code="$(req GET /api/v1/teams -H "If-None-Match: $ETAG")"
  check_status "conditional GET returns 304" 304 "$code"
  code="$(req GET /api/v1/seasons)"
  check_header_eq "ETag tracks the dataset, not the body" "etag" "$ETAG"
else
  bad "ETag header missing on successful response"
fi

code="$(req GET /api/v1/teams -H "Origin: https://example.com")"
check_header_eq "public CORS allows any origin" "access-control-allow-origin" "*"

code="$(req GET "/api/v1/players/abc_def")"
check_status "error response" 400 "$code"
if [ -z "$(header_value cache-control)" ]; then
  ok "errors are not cached [no Cache-Control]"
else
  bad "errors must not be cached [got Cache-Control: $(header_value cache-control)]"
fi

printf '\n%s passed, %s failed\n' "$PASSES" "$FAILURES"
if [ "$FAILURES" -ne 0 ]; then
  exit 1
fi
