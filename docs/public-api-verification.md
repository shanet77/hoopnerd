# Public API Verification Runbook (H3)

Post-deploy verification for the HoopNerd public API. Run this after a deploy
(`scripts/deploy-quadlet.sh` / the CI `deploy_prod` job) and whenever the
dataset, indexes, or rate limit change.

- Public base URL: `https://api.hoopnerd.xyz` (path prefix `/api/v1`)
- Contract reference: [`public-api.md`](./public-api.md), [`openapi.yaml`](../apps/api/openapi.yaml)
- Existing deploy gate only checks `GET /health` and the web root; this runbook
  goes further.

## 1. Smoke test

Run the automated matrix against production:

```bash
./scripts/verify-public-api.sh
```

Or against a local build / another host:

```bash
PUBLIC_API_BASE_URL=http://localhost:3001 ./scripts/verify-public-api.sh
./scripts/verify-public-api.sh https://staging.example.com
```

It checks:

- `200` shapes for health, version, seasons, teams, player search, player
  detail, team roster, and a valid team with an empty season.
- `400 INVALID_REQUEST` for bad query/path params (missing/empty `q`, bad
  `limit`, non-integer id, bad abbreviation/season).
- `404 PLAYER_NOT_FOUND` / `404 TEAM_NOT_FOUND`.
- Headers: `Cache-Control: public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400` on success, a dataset `ETag` shared across endpoints → `304`,
  `Access-Control-Allow-Origin: *`, and no `Cache-Control` on errors.

Exits non-zero on any failure. It **does not** test `429` — that is a deliberate,
separate procedure below, because it exhausts the caller's rate-limit budget.

## 2. Rate-limit check (ad-hoc / local only)

> Never run this during a deployment or from CI. It sends requests until the
> per-IP budget is exhausted, which lasts ~60s for the calling IP.

Prefer a local build (`PUBLIC_API_BASE_URL=http://localhost:3001`). For
production, run it from a machine you do not mind being throttled.

```bash
BASE="${PUBLIC_API_BASE_URL:-http://localhost:3001}"

# Read the configured budget (draft-8 headers).
curl -sS -D - -o /dev/null "$BASE/api/v1/teams" | grep -i '^ratelimit'

# Burst until 429.
for i in $(seq 1 200); do
  code=$(curl -sS -o /tmp/rl-body -D /tmp/rl-headers -w '%{http_code}' "$BASE/api/v1/teams")
  if [ "$code" = "429" ]; then
    echo "429 after $i requests"
    grep -i '^retry-after' /tmp/rl-headers
    cat /tmp/rl-body; echo
    break
  fi
done

# Exemptions must still succeed while the budget is exhausted.
curl -sS -o /dev/null -w 'health=%{http_code}\n'  "$BASE/health"
curl -sS -o /dev/null -w 'version=%{http_code}\n' "$BASE/api/version"
curl -sS -o /dev/null -w 'options=%{http_code}\n' -X OPTIONS "$BASE/api/v1/teams"
```

Expected: the burst ends in `429` with a `Retry-After` header and
`{"error":{"code":"RATE_LIMITED",...}}`; `health`, `version`, and `options`
return `200`/`204`, never `429`.

Then confirm the budget is per client and not shared by everyone: while the
bursting machine is still throttled, send one request from a machine on a
different network. It should return `200` with a fresh budget
(`ratelimit: ... r=59`), while the throttled machine keeps getting `429`. If
both are throttled, every caller is sharing one counter and per-IP limiting is
not actually in effect.

## 3. Inspect database latency

The API image has no `psql`; query the Postgres container on the VPS.

```bash
ssh <vps-host>          # e.g. the `racknerd` alias
cd ~/project/hoopnerd
set -a; . ./.env.prod; set +a
podman exec -i hoopnerd-postgres \
  psql -U "$DB_USER" -d "$DB_NAME"
```

Then run `EXPLAIN (ANALYZE, BUFFERS)` for each public query. Replace `<id>` and
`<season>` with real values.

```sql
-- Team roster: should use rosters_team_season_player_idx.
EXPLAIN (ANALYZE, BUFFERS)
SELECT p.id, p.player_name AS name, p.position
FROM rosters r
JOIN players p ON p.id = r.player_id
WHERE r.team_id = (SELECT id FROM teams WHERE abbreviation = 'LAL')
  AND r.season_year = 2024
ORDER BY p.player_name, p.id;

-- Player search: Seq Scan on players is expected at this size.
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, player_name AS name, position
FROM players
WHERE player_name ILIKE '%james%'
ORDER BY player_name, id
LIMIT 20;

-- Player detail: players by PK, rosters by player_id.
EXPLAIN (ANALYZE, BUFFERS)
SELECT p.id, p.player_name AS name, p.position, r.season_year,
       t.id AS team_id, t.abbreviation, t.team_name, t.city
FROM players p
LEFT JOIN rosters r ON r.player_id = p.id
LEFT JOIN teams t ON t.id = r.team_id
WHERE p.id = <id>
ORDER BY r.season_year DESC NULLS LAST, t.team_name, t.id;

-- Seasons and teams: small tables, any plan is fine.
EXPLAIN (ANALYZE, BUFFERS)
SELECT DISTINCT season_year FROM rosters ORDER BY season_year DESC;

EXPLAIN (ANALYZE, BUFFERS)
SELECT id, abbreviation, team_name AS name, city
FROM teams ORDER BY team_name, id;
```

What to look for:

- Roster query uses `rosters_team_season_player_idx` (B2), not a sequential
  scan of `rosters`.
- All query times are single-digit milliseconds. The dataset is ~29.6k
  player-season rows; anything slower means a missing index or bad plan.
- Player search on `ILIKE '%…%'` will `Seq Scan`. That is fine here; if it
  grows, add a `pg_trgm` GIN index instead of raising the limit.

Optional outside-in timing. **Watch the budget:** 5 endpoints × 50 samples
exceeds 60 requests/min, so temporarily raise `RATE_LIMIT_MAX` (step 4) or
sample fewer requests per endpoint.

```bash
for i in $(seq 1 50); do
  curl -sS -o /dev/null -w '%{time_total}\n' "$BASE/api/v1/teams"
done | sort -n | awk '{a[NR]=$1} END {printf "p50=%.3fs p95=%.3fs max=%.3fs\n", a[int(NR*0.5)], a[int(NR*0.95)], a[NR]}'
```

## 4. Tune the limit against real usage

The limit is `RATE_LIMIT_MAX` (default 60, per IP per minute), read from
`.env.prod` by the quadlet `EnvironmentFile`. The API does not log requests, so
use the edge-proxy access logs (goaccess, `steam2-goaccess`) for real volume.

1. Look at request volume and status codes for `/api/v1` and `/api` paths.
2. Check whether real users are getting `429`s:
   - If legitimate browsing/search hits `429`, raise `RATE_LIMIT_MAX`.
   - If it is abuse-shaped (one IP hammering), keep or lower it.
   - Keep the limit at roughly ≥2× observed peak legitimate per-IP usage.
3. Apply and restart:

   ```bash
   # edit RATE_LIMIT_MAX in ~/project/hoopnerd/.env.prod
   systemctl --user restart hoopnerd-api.service
   curl -sS -D - -o /dev/null https://api.hoopnerd.xyz/api/v1/teams | grep -i '^ratelimit-policy'
   ```

4. Rollback: restore the previous `RATE_LIMIT_MAX` and restart the service.

Note: the limit is shared across all `/api` routes per IP, and the frontend's
150 ms debounced player search is the main repeated caller. A shared NAT can
pool several users onto one budget — account for that when tuning.

## 5. Record the result

Capture, per run: commit/tag deployed, smoke-script result, worst query time,
endpoint p50/p95, configured `RATE_LIMIT_MAX`, and any 429 observations.
