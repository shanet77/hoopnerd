import type { Player } from "@repo/types";
import type {
  DailyPuzzleRecord,
  PlayersRepository,
  SoloRepository,
} from "@repo/database";
import { normalizeMaxMoves, type PuzzleGenerator } from "./PuzzleGenerator";

export const DEFAULT_DAILY_TIMEZONE = "America/New_York";
export const DEFAULT_DAILY_MAX_MOVES = 5;
export const DEFAULT_DAILY_SEASON_MIN = 2010;
export const DEFAULT_DAILY_SEASON_MAX = 2026;

export const getDailyPuzzleDate = (now: Date, timeZone: string): string => {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
};

export interface DailyPuzzle {
  puzzleDate: string;
  startPlayer: Player;
  targetPlayer: Player;
  par: number;
  maxMoves: number;
  seasonYearMin: number;
  seasonYearMax: number;
}

export interface DailyPuzzleServiceOptions {
  timeZone?: string;
  maxMoves?: number;
  seasonYearMin?: number;
  seasonYearMax?: number;
}

export class DailyPuzzleService {
  private readonly timeZone: string;
  private readonly maxMoves: number;
  private readonly seasonYearMin: number;
  private readonly seasonYearMax: number;

  constructor(
    private readonly players: PlayersRepository,
    private readonly solo: SoloRepository,
    private readonly generator: PuzzleGenerator,
    options: DailyPuzzleServiceOptions = {},
  ) {
    this.timeZone = options.timeZone ?? DEFAULT_DAILY_TIMEZONE;
    this.maxMoves = normalizeMaxMoves(
      options.maxMoves ?? DEFAULT_DAILY_MAX_MOVES,
    );
    this.seasonYearMin = options.seasonYearMin ?? DEFAULT_DAILY_SEASON_MIN;
    this.seasonYearMax = options.seasonYearMax ?? DEFAULT_DAILY_SEASON_MAX;
  }

  getToday(now: Date = new Date()): string {
    return getDailyPuzzleDate(now, this.timeZone);
  }

  async getOrCreate(puzzleDate: string): Promise<DailyPuzzle | null> {
    const existing = await this.solo.getDailyPuzzle(puzzleDate);
    if (existing) {
      const resolved = await this.resolve(existing);
      if (resolved) return resolved;
    }

    const generated = await this.generator.generate({
      maxMoves: this.maxMoves,
      seasonYearMin: this.seasonYearMin,
      seasonYearMax: this.seasonYearMax,
    });
    if (!generated) return null;

    const saved = await this.solo.saveDailyPuzzle({
      puzzleDate,
      startPlayerId: generated.startPlayer.id,
      targetPlayerId: generated.targetPlayer.id,
      par: generated.par,
      maxMoves: this.maxMoves,
    });
    return this.resolve(saved);
  }

  private async resolve(
    record: DailyPuzzleRecord | null,
  ): Promise<DailyPuzzle | null> {
    if (!record) return null;
    const [startPlayer, targetPlayer] = await Promise.all([
      this.players.getPlayerById(record.startPlayerId),
      this.players.getPlayerById(record.targetPlayerId),
    ]);
    if (!startPlayer || !targetPlayer) return null;
    return {
      puzzleDate: record.puzzleDate,
      startPlayer,
      targetPlayer,
      par: record.par,
      maxMoves: record.maxMoves,
      seasonYearMin: this.seasonYearMin,
      seasonYearMax: this.seasonYearMax,
    };
  }
}
