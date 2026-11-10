# HoopNerd
A real-time, multiplayer basketball trivia game where players connect athletes based on shared team-seasons.

## High-Level Architecture
- **Monorepo:** Managed via Turborepo.
- **Frontend (`apps/web`):** Next.js (App Router), Tailwind CSS, Socket.io-client.
- **Backend (`apps/api`):** Node.js/Express, Socket.io, PostgreSQL.
- **Shared (`packages/types`):** Single source of truth for TypeScript interfaces.
- **Data (`packages/database`):** Migrations, queries, and seed scripts.

## Database Schema
`runMigrations()` in `packages/database/src/migrate.ts` is the source of truth.
It is idempotent and runs on API startup and in the `db-seed` container.

```mermaid
erDiagram
    teams ||--o{ rosters : "team-season"
    players ||--o{ rosters : "team-season"
    players ||--o{ daily_puzzles : "start player"
    players ||--o{ daily_puzzles : "target player"

    teams {
        serial id PK
        varchar team_name
        varchar city
        char abbreviation UK
    }

    players {
        serial id PK
        varchar bref_id UK "null for name-only sources"
        varchar player_name
        varchar position
        smallint top_scorer_rank "NULL unless a top scorer"
    }

    rosters {
        int player_id PK,FK
        int team_id PK,FK
        int season_year PK
    }

    daily_puzzles {
        date puzzle_date PK
        int start_player_id FK
        int target_player_id FK
        int par
        int max_moves
        timestamptz created_at
    }

    daily_results {
        uuid user_id PK
        date puzzle_date PK
        boolean solved
        int moves_used
        timestamptz completed_at
    }

    solo_runs {
        serial id PK
        uuid user_id
        varchar display_name
        int streak_count
        varchar end_reason
        varchar mode
        timestamptz started_at
        timestamptz ended_at
    }

    solo_bests {
        uuid user_id PK
        varchar display_name
        int best_streak
        timestamptz updated_at
    }

    stats_events {
        serial id PK
        varchar event_type
        varchar player_name
        varchar team_name
        int season_year
        int streak_count
        timestamptz created_at
    }

    active_games {
        text id PK
        varchar kind PK
        jsonb state "snapshot, rehydrated on startup"
        timestamptz created_at
        timestamptz updated_at
    }
```

`rosters` is the only real join: its primary key *is* an edge in the player graph,
so "did these two connect?" is a single index lookup. Everything else is
per-user history (`solo_*`, `daily_*`) or an append-only log (`stats_events`).

## Development Commands
- `pnpm dev`: Starts both frontend and backend in parallel.
- `pnpm build`: Builds all apps and shared packages.
- `pnpm lint`: Runs linting across the entire monorepo.

## Local Development

Requires Docker (for Postgres) and pnpm.

```sh
# 1. Start Postgres and seed it (first run only for the seed step)
docker compose -f docker-compose.dev.yml up postgres -d
docker compose -f docker-compose.dev.yml run --rm --build db-seed

# 2. Start the API (:3001) and web app (:3000)
# NEXT_PUBLIC_EMBED_PARENT_ORIGINS lets the /embed/cpu route notify
# a locally-running parent page (see your host page's /play docs).
NEXT_PUBLIC_EMBED_PARENT_ORIGINS=http://localhost:4321 pnpm dev
```

- Lobby: <http://localhost:3000>
- Frameless CPU game (for embedding in an external host page): <http://localhost:3000/embed/cpu>
- API health: <http://localhost:3001/health>
- The embed accepts `?name=` and `?min=`/`?max=` season filters, e.g.
  `/embed/cpu?name=Shane&min=1996&max=1998`. Names are capped at 32 chars
  and seasons are clamped to the seeded range; invalid values fall back
  to a guest name / All Time.

No CORS configuration is needed locally: outside production the API
allows all origins (see `buildAllowedOrigins` in
`apps/api/src/serverUtils.ts`).

## Forgejo CI/CD (Actions)
- Workflow: `.forgejo/workflows/deploy.yml`
- CI helpers: `scripts/ci-build-images.sh`, `scripts/ci-deploy.sh`, `scripts/ci-verify-deploy.sh`, `scripts/ci-tag-release.sh`
- Deployment helper (executed on Racknerd via SSH): `scripts/deploy-quadlet.sh`
- Images: one root `Dockerfile` with `api`, `web` and `seed` targets sharing a single install/build stage
- Container orchestration: [Podman Quadlets](quadlet/) (replaces docker-compose)

### Required Forgejo Actions Secrets
- `DEPLOY_HOST` (Racknerd host/IP)
- `DEPLOY_USER`
- `DEPLOY_SSH_KEY` (raw OpenSSH/PEM private key with access to `DEPLOY_USER@DEPLOY_HOST`)
- `DEPLOY_PATH` (repo checkout path on the VPS)
- `IMAGE_BASE` (image prefix, e.g. `registry.example.com/hoopnerd`)
- `REGISTRY_URL` (registry host)
- `REGISTRY_NAMESPACE`

The deploy user on the VPS must have a persistent `podman login` to the registry.

`DEPLOY_KNOWN_HOSTS` is optional but recommended: it pins the SSH host key.
When unset the workflow trusts the host key on first use and prints a warning.

### Required Forgejo Actions Variables (repo/org `vars`)
- `PUBLIC_API_BASE_URL` (e.g. `https://api.hoopnerd.xyz`, checked after deploy)
- `PUBLIC_WEB_URL` (e.g. `https://hoopnerd.xyz`, checked after deploy)

### Optional Forgejo Actions Variables (repo/org `vars`)
- `NEXT_PUBLIC_API_URL`
- `NEXT_PUBLIC_API_HOST`
- `NEXT_PUBLIC_UMAMI_WEBSITE_ID`

### Deployment Behavior
- Pull requests run `test` (lint, build and test in one turbo run).
- Changes that only touch `docs/` or Markdown files skip the pipeline.
- Push to `main` builds the `api`, `web` and `db-seed` images on the host runner and pushes them to `zot`.
- Racknerd deploy then pulls tagged images from the registry and restarts services via Podman Quadlets (systemd units). No docker-compose on the VPS.
- The Caddy reverse proxy lives in the separate `edge-proxy` repo; this deploy never touches it.
- `workflow_dispatch` supports optional `image_tag` to redeploy an existing tag without rebuilding.
