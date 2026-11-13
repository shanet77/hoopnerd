import pool from "./index";

/**
 * Run all database migrations idempotently.
 *
 * Every statement uses IF NOT EXISTS so this is safe to call
 * repeatedly on every deploy or API startup. No data is destroyed.
 */
export async function runMigrations(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS teams (
      id SERIAL PRIMARY KEY,
      team_name VARCHAR(100) NOT NULL,
      city VARCHAR(100) NOT NULL,
      abbreviation CHAR(3) UNIQUE
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS players (
      id SERIAL PRIMARY KEY,
      bref_id VARCHAR(16),
      player_name VARCHAR(150) NOT NULL,
      position VARCHAR(50)
    );
  `);

  // Players are identified by Basketball-Reference id, not by name: distinct
  // players share names. Rows from name-only sources keep a NULL bref_id.
  await pool.query(`
    ALTER TABLE players ADD COLUMN IF NOT EXISTS bref_id VARCHAR(16);
  `);

  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS players_bref_id_key ON players (bref_id);
  `);

  await pool.query(`
    ALTER TABLE players DROP CONSTRAINT IF EXISTS players_player_name_key;
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS players_player_name_idx ON players (player_name);
  `);

  // All-time scoring rank (1 = most points); NULL for non-top scorers.
  // Written by the seed from datasets/top_scorers.csv.
  await pool.query(`
    ALTER TABLE players ADD COLUMN IF NOT EXISTS top_scorer_rank SMALLINT;
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS players_top_scorer_rank_idx
    ON players (top_scorer_rank) WHERE top_scorer_rank IS NOT NULL;
  `);

  await pool.query(`
    ALTER TABLE players ADD COLUMN IF NOT EXISTS slug VARCHAR(160);
  `);

  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS players_slug_key ON players (slug);
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS rosters (
      player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      season_year INTEGER NOT NULL,

      PRIMARY KEY (player_id, team_id, season_year)
    );
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS rosters_team_season_player_idx
    ON rosters (team_id, season_year, player_id);
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS player_aliases (
      name VARCHAR(150) PRIMARY KEY,
      player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS player_seasons (
      player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      season_year INTEGER NOT NULL,
      age SMALLINT,
      experience SMALLINT,
      position VARCHAR(50),

      PRIMARY KEY (player_id, season_year)
    );
  `);

  await pool.query(`
    ALTER TABLE player_seasons
    ADD COLUMN IF NOT EXISTS source VARCHAR(20) NOT NULL DEFAULT 'season_info';
  `);

  // Season-range filters (CPU season presets, starting-player selection).
  await pool.query(`
    CREATE INDEX IF NOT EXISTS rosters_season_player_idx
    ON rosters (season_year, player_id);
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS stats_events (
      id SERIAL PRIMARY KEY,
      event_type VARCHAR(30) NOT NULL,
      player_name VARCHAR(150),
      team_name VARCHAR(120),
      season_year INTEGER,
      streak_count INTEGER,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS stats_events_type_created_at_idx
    ON stats_events (event_type, created_at DESC);
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS solo_runs (
      id SERIAL PRIMARY KEY,
      user_id UUID NOT NULL,
      display_name VARCHAR(150) NOT NULL,
      streak_count INTEGER NOT NULL,
      end_reason VARCHAR(20) NOT NULL,
      mode VARCHAR(20) NOT NULL DEFAULT 'streak',
      started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      ended_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    ALTER TABLE solo_runs
    ADD COLUMN IF NOT EXISTS mode VARCHAR(20) NOT NULL DEFAULT 'streak';
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS solo_runs_mode_streak_idx
    ON solo_runs (mode, streak_count DESC);
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS solo_runs_streak_idx
    ON solo_runs (streak_count DESC);
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS solo_runs_user_idx
    ON solo_runs (user_id, streak_count DESC);
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS solo_bests (
      user_id UUID PRIMARY KEY,
      display_name VARCHAR(150) NOT NULL,
      best_streak INTEGER NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS daily_puzzles (
      puzzle_date DATE PRIMARY KEY,
      start_player_id INTEGER NOT NULL REFERENCES players(id),
      target_player_id INTEGER NOT NULL REFERENCES players(id),
      par INTEGER NOT NULL,
      max_moves INTEGER NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS daily_results (
      user_id UUID NOT NULL,
      puzzle_date DATE NOT NULL,
      solved BOOLEAN NOT NULL,
      moves_used INTEGER NOT NULL,
      completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (user_id, puzzle_date)
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS active_games (
      id TEXT NOT NULL,
      kind VARCHAR(10) NOT NULL,
      state JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (id, kind)
    );
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS active_games_kind_updated_at_idx
    ON active_games (kind, updated_at);
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS dataset_releases (
      id SERIAL PRIMARY KEY,
      version VARCHAR(64) NOT NULL,
      released_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS dataset_releases_version_idx
    ON dataset_releases (version, id DESC);
  `);

  // Previously created for a CPU difficulty that was never built; unused.
  await pool.query(`
    DROP MATERIALIZED VIEW IF EXISTS player_connection_counts;
  `);

  console.log("Database schema ensured (runMigrations).");
}

// CLI mode — run standalone, then close the pool
if (require.main === module) {
  runMigrations()
    .then(() => {
      console.log("Database schema created successfully!");
    })
    .catch((error) => {
      console.error("Error during migration:", error);
      process.exit(1);
    })
    .finally(() => pool.end());
}
