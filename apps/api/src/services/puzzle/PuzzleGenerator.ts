import type { Player } from "@repo/types";
import type { PlayersRepository } from "@repo/database";
import { ConnectionSolver } from "./ConnectionSolver";

export interface PuzzleGenerationOptions {
  maxMoves: number;
  seasonYearMin?: number;
  seasonYearMax?: number;
  minDepth?: number;
  attempts?: number;
  maxExpansions?: number;
}

export interface GeneratedPuzzle {
  startPlayer: Player;
  targetPlayer: Player;
  par: number;
}

const DEFAULT_ATTEMPTS = 5;
const DEFAULT_EXPANSION_BUDGET = 400;
const MIN_INTERESTING_DEPTH = 2;
const MIN_MAX_MOVES = 2;
const MAX_MAX_MOVES = 10;
const DEFAULT_MAX_MOVES = 5;

export const normalizeMaxMoves = (maxMoves?: number): number => {
  if (maxMoves === undefined || !Number.isFinite(maxMoves)) {
    return DEFAULT_MAX_MOVES;
  }
  return Math.min(MAX_MAX_MOVES, Math.max(MIN_MAX_MOVES, Math.floor(maxMoves)));
};

const pickRandom = <T>(items: T[]): T =>
  items[Math.floor(Math.random() * items.length)];

export class PuzzleGenerator {
  constructor(
    private readonly players: PlayersRepository,
    private readonly solver: ConnectionSolver,
  ) {}

  async generate(
    options: PuzzleGenerationOptions,
  ): Promise<GeneratedPuzzle | null> {
    const maxMoves = Math.max(1, Math.floor(options.maxMoves));
    const attempts = options.attempts ?? DEFAULT_ATTEMPTS;
    const configuredDepth = Math.max(
      MIN_INTERESTING_DEPTH,
      options.minDepth ?? Math.ceil(maxMoves / 2),
    );
    const minDepth = Math.min(configuredDepth, maxMoves);

    for (let attempt = 0; attempt < attempts; attempt++) {
      const startPlayer = await this.players.getRandomTopScorer(
        undefined,
        options.seasonYearMin,
        options.seasonYearMax,
      );
      if (!startPlayer) continue;

      const { depths } = await this.solver.explore(startPlayer.id, {
        maxHops: maxMoves,
        maxExpansions: options.maxExpansions ?? DEFAULT_EXPANSION_BUDGET,
        seasonYearMin: options.seasonYearMin,
        seasonYearMax: options.seasonYearMax,
      });

      const candidates = Array.from(depths.entries()).filter(
        ([id, depth]) =>
          id !== startPlayer.id &&
          depth <= maxMoves &&
          depth >= MIN_INTERESTING_DEPTH,
      );
      const preferred = candidates.filter(([, depth]) => depth >= minDepth);
      const pool = preferred.length > 0 ? preferred : candidates;
      if (pool.length === 0) continue;

      const [targetId, par] = pickRandom(pool);
      const targetPlayer = await this.players.getPlayerById(targetId);
      if (!targetPlayer) continue;

      return { startPlayer, targetPlayer, par };
    }

    return null;
  }
}
