import type { Pool } from "pg";
import type { SoloLeaderboardEntry } from "@repo/types";
import type {
  SoloRepository,
  SoloRunRecord,
  SoloRunRecordResult,
  DailyPuzzleRecord,
  DailyResultRecord,
} from "../repository";

const DAILY_PUZZLE_COLUMNS = `
  puzzle_date::text AS "puzzleDate",
  start_player_id AS "startPlayerId",
  target_player_id AS "targetPlayerId",
  par,
  max_moves AS "maxMoves"
`;

export class PgSoloRepository implements SoloRepository {
  constructor(private pool: Pool) {}

  async recordSoloRun(run: SoloRunRecord): Promise<SoloRunRecordResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");

      await client.query(
        `
        INSERT INTO solo_runs (user_id, display_name, streak_count, end_reason, started_at, ended_at, mode)
        VALUES ($1, $2, $3, $4, $5, NOW(), $6)
      `,
        [
          run.userId,
          run.displayName,
          run.streakCount,
          run.endReason,
          run.startedAt,
          run.mode,
        ],
      );

      if (run.mode !== "streak") {
        await client.query("COMMIT");
        return { bestStreak: run.streakCount, isNewBest: false };
      }

      const best = await client.query(
        `
        WITH prev AS (
          SELECT best_streak FROM solo_bests WHERE user_id = $1
        ), upsert AS (
          INSERT INTO solo_bests (user_id, display_name, best_streak)
          VALUES ($1, $2, $3)
          ON CONFLICT (user_id) DO UPDATE
            SET best_streak = GREATEST(solo_bests.best_streak, EXCLUDED.best_streak),
                display_name = EXCLUDED.display_name,
                updated_at = NOW()
          RETURNING best_streak
        )
        SELECT upsert.best_streak, (SELECT best_streak FROM prev) AS previous FROM upsert
      `,
        [run.userId, run.displayName, run.streakCount],
      );

      await client.query("COMMIT");

      const row = best.rows[0];
      return {
        bestStreak: row.best_streak,
        isNewBest: row.previous === null || row.best_streak > row.previous,
      };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }

  async getSoloLeaderboard(
    windowDays: number,
    timezone: string,
    limit: number,
  ): Promise<SoloLeaderboardEntry[]> {
    const timeFilter = `
      ended_at AT TIME ZONE $1 >= (NOW() AT TIME ZONE $1) - ($2 || ' days')::interval
    `;
    const result = await this.pool.query(
      `
      SELECT user_id AS "userId", display_name AS name, streak
      FROM (
        SELECT DISTINCT ON (user_id) user_id, display_name, streak_count AS streak
        FROM solo_runs
        WHERE mode = 'streak'
          AND ${timeFilter}
        ORDER BY user_id, streak_count DESC, ended_at DESC
      ) best
      ORDER BY streak DESC, name ASC
      LIMIT $3
    `,
      [timezone, windowDays, limit],
    );
    return result.rows;
  }

  async getSoloBest(userId: string): Promise<number> {
    const result = await this.pool.query(
      `SELECT best_streak FROM solo_bests WHERE user_id = $1`,
      [userId],
    );
    return result.rows.length > 0 ? result.rows[0].best_streak : 0;
  }

  async getDailyPuzzle(puzzleDate: string): Promise<DailyPuzzleRecord | null> {
    const result = await this.pool.query(
      `SELECT ${DAILY_PUZZLE_COLUMNS} FROM daily_puzzles WHERE puzzle_date = $1`,
      [puzzleDate],
    );
    return result.rows[0] ?? null;
  }

  async saveDailyPuzzle(record: DailyPuzzleRecord): Promise<DailyPuzzleRecord> {
    const inserted = await this.pool.query(
      `
      INSERT INTO daily_puzzles
        (puzzle_date, start_player_id, target_player_id, par, max_moves)
      VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (puzzle_date) DO NOTHING
      RETURNING ${DAILY_PUZZLE_COLUMNS}
    `,
      [
        record.puzzleDate,
        record.startPlayerId,
        record.targetPlayerId,
        record.par,
        record.maxMoves,
      ],
    );
    if (inserted.rows.length > 0) return inserted.rows[0];

    const existing = await this.getDailyPuzzle(record.puzzleDate);
    if (!existing) {
      throw new Error(
        `Failed to persist daily puzzle for ${record.puzzleDate}`,
      );
    }
    return existing;
  }

  async getDailyResult(
    userId: string,
    puzzleDate: string,
  ): Promise<DailyResultRecord | null> {
    const result = await this.pool.query(
      `
      SELECT user_id AS "userId", puzzle_date::text AS "puzzleDate",
             solved, moves_used AS "movesUsed"
      FROM daily_results
      WHERE user_id = $1 AND puzzle_date = $2
    `,
      [userId, puzzleDate],
    );
    return result.rows[0] ?? null;
  }

  async saveDailyResult(record: DailyResultRecord): Promise<void> {
    await this.pool.query(
      `
      INSERT INTO daily_results (user_id, puzzle_date, solved, moves_used)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (user_id, puzzle_date) DO NOTHING
    `,
      [record.userId, record.puzzleDate, record.solved, record.movesUsed],
    );
  }
}
