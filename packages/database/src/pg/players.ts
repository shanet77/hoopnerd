import type { Pool } from "pg";
import { formatSeasonLabel } from "@repo/types";
import type {
  Player,
  PlayerConnection,
  PublicPlayer,
  PublicPlayerDetail,
  PublicRosterPlayer,
  PublicSeasonTeamRoster,
  PublicSharedStint,
  PublicTeam,
  PublicTeammates,
} from "@repo/types";
import type {
  PlayersRepository,
  RosterSnapshotSource,
  TeamStint,
} from "../repository";
import type { RosterSnapshot } from "../rosterGraph/RosterGraph";
import {
  comparePublicSharedStints,
  comparePublicTeammates,
} from "../publicOrdering";
import { DEFAULT_TOP_SCORERS_LIMIT } from "../topScorers";

export class PgPlayersRepository
  implements PlayersRepository, RosterSnapshotSource
{
  constructor(private pool: Pool) {}

  async loadRosterSnapshot(): Promise<RosterSnapshot> {
    const [players, teams, stints] = await Promise.all([
      this.pool.query(
        `SELECT id, slug, player_name AS name, position FROM players`,
      ),
      this.pool.query(
        `
        SELECT id, abbreviation, team_name AS name, city, LOWER(abbreviation) AS slug
        FROM teams
      `,
      ),
      this.pool.query(
        `SELECT player_id AS "playerId", team_id AS "teamId", season_year AS "seasonYear" FROM rosters`,
      ),
    ]);
    return { players: players.rows, teams: teams.rows, stints: stints.rows };
  }

  async searchPlayers(query: string): Promise<Player[]> {
    const sql = `
      SELECT p.id, p.player_name AS name, p.position,
             array_agg(DISTINCT r.season_year) FILTER (WHERE r.season_year IS NOT NULL) AS seasons
      FROM players p
      LEFT JOIN rosters r ON r.player_id = p.id
      WHERE p.player_name ILIKE $1
      GROUP BY p.id, p.player_name, p.position
      ORDER BY p.player_name
    `;
    const result = await this.pool.query(sql, [`%${query.trim()}%`]);
    return result.rows;
  }

  async getRandomPlayer(): Promise<Player | null> {
    const sql = `
      WITH max_id AS (
        SELECT MAX(id) AS max_id FROM players
      )
      SELECT id, player_name AS name, position
      FROM players
      WHERE id >= (SELECT FLOOR(RANDOM() * max_id) + 1 FROM max_id)
      ORDER BY id
      LIMIT 1
    `;
    const result = await this.pool.query(sql);
    return result.rows.length > 0 ? result.rows[0] : null;
  }

  async getRandomTopScorer(
    limit: number = DEFAULT_TOP_SCORERS_LIMIT,
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<Player | null> {
    const hasSeasonRange =
      seasonYearMin !== undefined && seasonYearMax !== undefined;
    const seasonFilter = hasSeasonRange
      ? `AND EXISTS (
           SELECT 1 FROM rosters r
           WHERE r.player_id = p.id AND r.season_year BETWEEN $2 AND $3
         )`
      : "";
    const seasonParams = hasSeasonRange ? [seasonYearMin, seasonYearMax] : [];

    const topScorer = await this.pool.query(
      `
      SELECT p.id, p.player_name AS name, p.position
      FROM players p
      WHERE p.top_scorer_rank <= $1 ${seasonFilter}
      ORDER BY RANDOM()
      LIMIT 1
    `,
      [limit, ...seasonParams],
    );
    if (topScorer.rows.length > 0) return topScorer.rows[0];

    if (!hasSeasonRange) {
      console.warn(
        "getRandomTopScorer: no ranked top scorers (has the seed run?), falling back to any rostered player",
      );
    }
    const fallback = await this.pool.query(
      `
      SELECT p.id, p.player_name AS name, p.position
      FROM players p
      WHERE EXISTS (
        SELECT 1 FROM rosters r
        WHERE r.player_id = p.id ${hasSeasonRange ? "AND r.season_year BETWEEN $1 AND $2" : ""}
      )
      ORDER BY RANDOM()
      LIMIT 1
    `,
      seasonParams,
    );
    return fallback.rows.length > 0 ? fallback.rows[0] : null;
  }

  async getPlayerById(id: number): Promise<Player | null> {
    const result = await this.pool.query(
      `SELECT id, player_name AS name, position FROM players WHERE id = $1`,
      [id],
    );
    return result.rows.length > 0 ? result.rows[0] : null;
  }

  async validateMove(
    playerAId: number,
    playerBId: number,
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<boolean> {
    const playersCheck = await this.pool.query(
      `SELECT COUNT(*) as count FROM players WHERE id IN ($1, $2)`,
      [playerAId, playerBId],
    );
    if (parseInt(playersCheck.rows[0].count) < 2) return false;

    if (seasonYearMin !== undefined && seasonYearMax !== undefined) {
      const result = await this.pool.query(
        `
        SELECT 1 FROM rosters r1
        JOIN rosters r2 ON r1.team_id = r2.team_id AND r1.season_year = r2.season_year
        WHERE r1.player_id = $1 AND r2.player_id = $2
          AND r1.season_year >= $3 AND r1.season_year <= $4
        LIMIT 1
      `,
        [playerAId, playerBId, seasonYearMin, seasonYearMax],
      );
      return result.rows.length > 0;
    }

    const result = await this.pool.query(
      `
      SELECT 1 FROM rosters r1
      JOIN rosters r2 ON r1.team_id = r2.team_id AND r1.season_year = r2.season_year
      WHERE r1.player_id = $1 AND r2.player_id = $2
      LIMIT 1
    `,
      [playerAId, playerBId],
    );
    return result.rows.length > 0;
  }

  async getConnectionDetails(
    playerAId: number,
    playerBId: number,
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<PlayerConnection | null> {
    const params: number[] = [playerAId, playerBId];
    let seasonClause = "";
    if (seasonYearMin !== undefined && seasonYearMax !== undefined) {
      seasonClause = "AND r1.season_year >= $3 AND r1.season_year <= $4";
      params.push(seasonYearMin, seasonYearMax);
    }

    const result = await this.pool.query(
      `
      SELECT
        p1.id as from_id, p1.player_name as from_name, p1.position as from_position,
        p2.id as to_id, p2.player_name as to_name, p2.position as to_position,
        r1.season_year, t.team_name
      FROM rosters r1
      JOIN rosters r2 ON r1.team_id = r2.team_id AND r1.season_year = r2.season_year
      JOIN teams t ON r1.team_id = t.id
      JOIN players p1 ON r1.player_id = p1.id
      JOIN players p2 ON r2.player_id = p2.id
      WHERE r1.player_id = $1 AND r2.player_id = $2 ${seasonClause}
      LIMIT 1
    `,
      params,
    );

    if (result.rows.length === 0) return null;
    const row = result.rows[0];
    return {
      fromPlayer: {
        id: row.from_id,
        name: row.from_name,
        position: row.from_position,
      },
      toPlayer: {
        id: row.to_id,
        name: row.to_name,
        position: row.to_position,
      },
      seasonYear: row.season_year,
      teamName: row.team_name,
    };
  }

  async getValidCandidates(
    playerId: number,
    usedPlayerIds: number[],
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<Player[]> {
    const params: (number | number[])[] = [playerId, usedPlayerIds];
    let seasonClause = "";
    if (seasonYearMin !== undefined && seasonYearMax !== undefined) {
      seasonClause = "AND r1.season_year >= $3 AND r1.season_year <= $4";
      params.push(seasonYearMin, seasonYearMax);
    }

    const result = await this.pool.query(
      `
      SELECT DISTINCT p.id, p.player_name AS name, p.position
      FROM rosters r1
      JOIN rosters r2 ON r1.team_id = r2.team_id AND r1.season_year = r2.season_year
      JOIN players p ON r2.player_id = p.id
      WHERE r1.player_id = $1
        AND p.id != ALL($2::int[])${seasonClause ? " " + seasonClause : ""}
      ORDER BY p.player_name
    `,
      params,
    );
    return result.rows;
  }

  async hasAnyValidMove(
    playerId: number,
    usedPlayerIds: number[],
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<boolean> {
    const params: (number | number[])[] = [playerId, usedPlayerIds];
    let seasonClause = "";
    if (seasonYearMin !== undefined && seasonYearMax !== undefined) {
      seasonClause = "AND r1.season_year >= $3 AND r1.season_year <= $4";
      params.push(seasonYearMin, seasonYearMax);
    }

    const result = await this.pool.query(
      `
      SELECT EXISTS (
        SELECT 1
        FROM rosters r1
        JOIN rosters r2 ON r1.team_id = r2.team_id AND r1.season_year = r2.season_year
        JOIN players p ON r2.player_id = p.id
        WHERE r1.player_id = $1
          AND p.id != ALL($2::int[])${seasonClause ? " " + seasonClause : ""}
        LIMIT 1
      ) AS has_move
    `,
      params,
    );
    return result.rows[0]?.has_move === true;
  }

  async getTeammateIds(
    playerId: number,
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<number[]> {
    const params: number[] = [playerId];
    let seasonClause = "";
    if (seasonYearMin !== undefined && seasonYearMax !== undefined) {
      seasonClause = "AND r1.season_year >= $2 AND r1.season_year <= $3";
      params.push(seasonYearMin, seasonYearMax);
    }

    const result = await this.pool.query(
      `
      SELECT DISTINCT r2.player_id AS id
      FROM rosters r1
      JOIN rosters r2 ON r1.team_id = r2.team_id AND r1.season_year = r2.season_year
      WHERE r1.player_id = $1
        AND r2.player_id != $1${seasonClause ? " " + seasonClause : ""}
    `,
      params,
    );
    return result.rows.map((row: { id: number }) => row.id);
  }

  async getSeasons(): Promise<number[]> {
    const result = await this.pool.query(
      `SELECT DISTINCT season_year FROM rosters ORDER BY season_year DESC`,
    );
    return result.rows.map((row: { season_year: number }) => row.season_year);
  }

  async searchPublicPlayers(
    query: string,
    limit: number,
  ): Promise<PublicPlayer[]> {
    const result = await this.pool.query(
      `
      SELECT id, slug, player_name AS name, position
      FROM players
      WHERE player_name ILIKE $1
      ORDER BY player_name, id
      LIMIT $2
    `,
      [`%${query.trim()}%`, limit],
    );
    return result.rows;
  }

  async getPublicPlayerDetail(
    id: number,
  ): Promise<PublicPlayerDetail | null> {
    const result = await this.pool.query(
      `
      SELECT p.id, p.slug, p.player_name AS name, p.position,
             r.season_year, t.id AS team_id, t.abbreviation,
             t.team_name, t.city, LOWER(t.abbreviation) AS team_slug,
             ps.age, ps.experience, ps.position AS season_position
      FROM players p
      LEFT JOIN rosters r ON r.player_id = p.id
      LEFT JOIN teams t ON t.id = r.team_id
      LEFT JOIN player_seasons ps
        ON ps.player_id = p.id AND ps.season_year = r.season_year
      WHERE p.id = $1
      ORDER BY r.season_year DESC NULLS LAST, t.team_name, t.id
    `,
      [id],
    );
    if (result.rows.length === 0) return null;

    const first = result.rows[0];
    const rosters = result.rows
      .filter((row) => row.team_id !== null)
      .map((row) => ({
        seasonYear: row.season_year,
        seasonLabel: formatSeasonLabel(row.season_year),
        team: {
          id: row.team_id,
          abbreviation: row.abbreviation,
          name: row.team_name,
          city: row.city,
          slug: row.team_slug,
        },
        age: row.age,
        experience: row.experience,
        position: row.season_position,
      }));

    return {
      id: first.id,
      slug: first.slug,
      name: first.name,
      position: first.position,
      rosters,
    };
  }

  async getPlayerIdBySlug(slug: string): Promise<number | null> {
    const result = await this.pool.query(
      `SELECT id FROM players WHERE slug = $1`,
      [slug],
    );
    return result.rows[0]?.id ?? null;
  }

  async listTeams(): Promise<PublicTeam[]> {
    const result = await this.pool.query(
      `
      SELECT id, abbreviation, team_name AS name, city, LOWER(abbreviation) AS slug
      FROM teams
      ORDER BY team_name, id
    `,
    );
    return result.rows;
  }

  async getTeamByAbbreviation(
    abbreviation: string,
  ): Promise<PublicTeam | null> {
    const result = await this.pool.query(
      `
      SELECT id, abbreviation, team_name AS name, city, LOWER(abbreviation) AS slug
      FROM teams
      WHERE abbreviation = $1
    `,
      [abbreviation],
    );
    return result.rows[0] ?? null;
  }

  async getTeamRoster(
    teamId: number,
    seasonYear: number,
  ): Promise<PublicRosterPlayer[]> {
    const result = await this.pool.query(
      `
      SELECT p.id, p.slug, p.player_name AS name, p.position,
             ps.age, ps.experience, ps.position AS "seasonPosition"
      FROM rosters r
      JOIN players p ON p.id = r.player_id
      LEFT JOIN player_seasons ps
        ON ps.player_id = p.id AND ps.season_year = r.season_year
      WHERE r.team_id = $1 AND r.season_year = $2
      ORDER BY p.player_name, p.id
    `,
      [teamId, seasonYear],
    );
    return result.rows;
  }

  async getSeasonRosters(
    seasonYear: number,
  ): Promise<PublicSeasonTeamRoster[]> {
    const result = await this.pool.query(
      `
      SELECT t.id AS team_id, t.abbreviation, t.team_name, t.city,
             LOWER(t.abbreviation) AS team_slug,
             p.id, p.slug, p.player_name AS name, p.position,
             ps.age, ps.experience, ps.position AS season_position
      FROM rosters r
      JOIN teams t ON t.id = r.team_id
      JOIN players p ON p.id = r.player_id
      LEFT JOIN player_seasons ps
        ON ps.player_id = p.id AND ps.season_year = r.season_year
      WHERE r.season_year = $1
      ORDER BY t.team_name, t.id, p.player_name, p.id
    `,
      [seasonYear],
    );

    const rosters: PublicSeasonTeamRoster[] = [];
    for (const row of result.rows) {
      let current = rosters[rosters.length - 1];
      if (current?.team.id !== row.team_id) {
        current = {
          team: {
            id: row.team_id,
            abbreviation: row.abbreviation,
            name: row.team_name,
            city: row.city,
            slug: row.team_slug,
          },
          players: [],
        };
        rosters.push(current);
      }
      current.players.push({
        id: row.id,
        slug: row.slug,
        name: row.name,
        position: row.position,
        age: row.age,
        experience: row.experience,
        seasonPosition: row.season_position,
      });
    }
    return rosters;
  }

  async getTeamStints(
    teamIds: number[],
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<TeamStint[]> {
    const ranged = seasonYearMin !== undefined && seasonYearMax !== undefined;
    const result = await this.pool.query(
      `
      SELECT p.id, p.slug, p.player_name AS name, p.position,
             r.team_id, r.season_year
      FROM rosters r
      JOIN players p ON p.id = r.player_id
      WHERE r.team_id = ANY($1::int[])
        AND ($2::int IS NULL OR r.season_year BETWEEN $2 AND $3)
    `,
      [teamIds, ranged ? seasonYearMin : null, ranged ? seasonYearMax : null],
    );
    return result.rows.map((row) => ({
      player: {
        id: row.id,
        slug: row.slug,
        name: row.name,
        position: row.position,
      },
      teamId: row.team_id,
      seasonYear: row.season_year,
    }));
  }

  async getPublicTeammates(
    playerId: number,
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<PublicTeammates | null> {
    const playerResult = await this.pool.query(
      `
      SELECT id, slug, player_name AS name, position
      FROM players
      WHERE id = $1
    `,
      [playerId],
    );
    const player = playerResult.rows[0];
    if (!player) return null;

    const params: number[] = [playerId];
    let seasonClause = "";
    if (seasonYearMin !== undefined && seasonYearMax !== undefined) {
      seasonClause = "AND season_year >= $2 AND season_year <= $3";
      params.push(seasonYearMin, seasonYearMax);
    }

    const result = await this.pool.query(
      `
      WITH stints AS (
        SELECT team_id, season_year
        FROM rosters
        WHERE player_id = $1${seasonClause ? " " + seasonClause : ""}
      ),
      shared AS (
        SELECT r.player_id AS "teammateId", s.team_id AS "teamId",
               s.season_year AS "seasonYear"
        FROM stints s
        JOIN rosters r
          ON r.team_id = s.team_id AND r.season_year = s.season_year
        WHERE r.player_id != $1
      )
      SELECT sh."teammateId", p.slug, p.player_name AS name, p.position,
             sh."teamId", sh."seasonYear",
             t.abbreviation, t.team_name AS "teamName", t.city
      FROM shared sh
      JOIN players p ON p.id = sh."teammateId"
      JOIN teams t ON t.id = sh."teamId"
    `,
      params,
    );

    const byTeammate = new Map<
      number,
      { player: PublicPlayer; shared: PublicSharedStint[] }
    >();
    for (const row of result.rows) {
      let entry = byTeammate.get(row.teammateId);
      if (!entry) {
        entry = {
          player: {
            id: row.teammateId,
            slug: row.slug,
            name: row.name,
            position: row.position,
          },
          shared: [],
        };
        byTeammate.set(row.teammateId, entry);
      }
      entry.shared.push({
        seasonYear: row.seasonYear,
        seasonLabel: formatSeasonLabel(row.seasonYear),
        team: {
          id: row.teamId,
          abbreviation: row.abbreviation,
          name: row.teamName,
          city: row.city,
          slug: row.abbreviation.toLowerCase(),
        },
      });
    }

    const teammates = Array.from(byTeammate.values());
    for (const teammate of teammates) {
      teammate.shared.sort(comparePublicSharedStints);
    }
    teammates.sort(comparePublicTeammates);
    return { player, teammates };
  }
}
