import type { Pool } from "pg";
import type { DatasetRepository, DatasetSnapshot } from "../repository";

export const DATASET_VERSION_LENGTH = 16;

const FINGERPRINT_SQL = `
  SELECT LEFT(md5(concat_ws(':',
    (SELECT md5(COALESCE(string_agg(p::text, '|' ORDER BY p.id), '')) FROM players p),
    (SELECT md5(COALESCE(string_agg(t::text, '|' ORDER BY t.id), '')) FROM teams t),
    (SELECT md5(COALESCE(string_agg(r::text, '|' ORDER BY r.player_id, r.team_id, r.season_year), '')) FROM rosters r),
    (SELECT md5(COALESCE(string_agg(s::text, '|' ORDER BY s.player_id, s.season_year), '')) FROM player_seasons s)
  )), ${DATASET_VERSION_LENGTH}) AS version
`;

type SnapshotRow = {
  version: string;
  updated_at: Date | null;
  first_season: number | null;
  last_season: number | null;
  players: number;
  teams: number;
  seasons: number;
  roster_entries: number;
};

export class PgDatasetRepository implements DatasetRepository {
  constructor(private pool: Pool) {}

  async getDatasetSnapshot(): Promise<DatasetSnapshot> {
    const result = await this.pool.query<SnapshotRow>(`
      WITH fingerprint AS (${FINGERPRINT_SQL})
      SELECT
        f.version,
        (
          SELECT released_at FROM dataset_releases
          WHERE version = f.version
          ORDER BY id DESC
          LIMIT 1
        ) AS updated_at,
        (SELECT MIN(season_year) FROM rosters) AS first_season,
        (SELECT MAX(season_year) FROM rosters) AS last_season,
        (SELECT COUNT(*)::int FROM players) AS players,
        (SELECT COUNT(*)::int FROM teams) AS teams,
        (SELECT COUNT(DISTINCT season_year)::int FROM rosters) AS seasons,
        (SELECT COUNT(*)::int FROM rosters) AS roster_entries
      FROM fingerprint f
    `);
    const row = result.rows[0];
    return {
      version: row.version,
      updatedAt: row.updated_at,
      firstSeasonYear: row.first_season,
      lastSeasonYear: row.last_season,
      counts: {
        players: row.players,
        teams: row.teams,
        seasons: row.seasons,
        rosterEntries: row.roster_entries,
      },
    };
  }

  async recordDatasetRelease(): Promise<{ version: string; recorded: boolean }> {
    const result = await this.pool.query<{ version: string; recorded: boolean }>(`
      WITH fingerprint AS (${FINGERPRINT_SQL}),
      latest AS (
        SELECT version FROM dataset_releases ORDER BY id DESC LIMIT 1
      ),
      inserted AS (
        INSERT INTO dataset_releases (version)
        SELECT f.version FROM fingerprint f
        WHERE f.version IS DISTINCT FROM (SELECT version FROM latest)
        RETURNING version
      )
      SELECT f.version, EXISTS (SELECT 1 FROM inserted) AS recorded
      FROM fingerprint f
    `);
    return result.rows[0];
  }
}
