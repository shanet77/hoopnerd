import type {
  Player,
  SoloEndReason,
  SoloMode,
  SoloRunState,
} from "@repo/types";
import type { PlayersRepository, SoloRepository } from "@repo/database";
import type { SoloMoveOutcome, SoloRunEntry } from "./events";
import { generateRunId } from "./RunIds";
import type { SoloPersistence } from "./SoloPersistence";
import { ConnectionSolver } from "../puzzle/ConnectionSolver";
import type { DailyPuzzle } from "../puzzle/DailyPuzzle";
import {
  normalizeMaxMoves,
  type PuzzleGenerator,
} from "../puzzle/PuzzleGenerator";

const STARTING_PLAYER_ATTEMPTS = 5;

export interface SoloRunLifecycleDependencies {
  players: PlayersRepository;
  solo: SoloRepository;
  persistence: SoloPersistence;
  runs: Map<string, SoloRunEntry>;
  puzzleGenerator: PuzzleGenerator;
  solver: ConnectionSolver;
}

interface EndDetails {
  solved?: boolean;
  movesRemaining?: number;
}

export class SoloRunLifecycle {
  constructor(private readonly deps: SoloRunLifecycleDependencies) {}

  async create(
    userId: string,
    displayName: string,
    seasonYearMin?: number,
    seasonYearMax?: number,
    mode: SoloMode = "streak",
    maxMoves?: number,
  ): Promise<SoloRunState | null> {
    if (mode === "daily") return null;

    let startingPlayer: Player | null = null;
    let puzzle: SoloRunState["puzzle"];

    if (mode === "puzzle") {
      const limit = normalizeMaxMoves(maxMoves);
      const generated = await this.deps.puzzleGenerator.generate({
        maxMoves: limit,
        seasonYearMin,
        seasonYearMax,
      });
      if (!generated) return null;
      startingPlayer = generated.startPlayer;
      puzzle = { targetPlayer: generated.targetPlayer, maxMoves: limit };
    } else {
      for (let i = 0; i < STARTING_PLAYER_ATTEMPTS; i++) {
        const candidate = await this.deps.players.getRandomTopScorer(
          undefined,
          seasonYearMin,
          seasonYearMax,
        );
        if (!candidate) break;
        const hasMoves = await this.deps.players.hasAnyValidMove(
          candidate.id,
          [candidate.id],
          seasonYearMin,
          seasonYearMax,
        );
        if (hasMoves) {
          startingPlayer = candidate;
          break;
        }
        startingPlayer = candidate;
      }
    }

    if (!startingPlayer) return null;

    const run = this.buildRun(
      userId,
      displayName,
      startingPlayer,
      seasonYearMin,
      seasonYearMax,
      puzzle,
    );
    await this.persistRun(run);
    return run;
  }

  async createDaily(
    userId: string,
    displayName: string,
    puzzle: DailyPuzzle,
  ): Promise<SoloRunState | null> {
    const run = this.buildRun(
      userId,
      displayName,
      puzzle.startPlayer,
      puzzle.seasonYearMin,
      puzzle.seasonYearMax,
      {
        targetPlayer: puzzle.targetPlayer,
        maxMoves: puzzle.maxMoves,
        puzzleDate: puzzle.puzzleDate,
      },
    );
    await this.persistRun(run);
    return run;
  }

  private buildRun(
    userId: string,
    displayName: string,
    startingPlayer: Player,
    seasonYearMin: number | undefined,
    seasonYearMax: number | undefined,
    puzzle: SoloRunState["puzzle"],
  ): SoloRunState {
    return {
      roomId: generateRunId((id) => this.deps.runs.has(id)),
      userId,
      displayName,
      players: [],
      moves: [],
      currentPlayerIndex: 0,
      gameStarted: true,
      gameCompleted: false,
      winner: null,
      startingPlayer,
      connections: [],
      lastConnectedPlayer: startingPlayer,
      friendsOnly: false,
      statsRecorded: false,
      endReason: undefined,
      seasonYearMin,
      seasonYearMax,
      puzzle,
    };
  }

  private async persistRun(run: SoloRunState): Promise<void> {
    this.deps.runs.set(run.roomId, {
      run,
      startedAt: new Date(),
      lastActivityAt: Date.now(),
      endRecorded: false,
      pending: false,
    });
    await this.deps.persistence.saveRun(run.roomId);
  }

  async endWithOutcome(
    entry: SoloRunEntry,
    reason: SoloEndReason,
    message: string,
    moveAccepted: boolean,
    details: EndDetails = {},
  ): Promise<SoloMoveOutcome> {
    const run = entry.run;
    run.gameCompleted = true;
    run.endReason = reason;
    const streak = run.moves.length;
    const puzzle = run.puzzle;
    const puzzleDetails: EndDetails = puzzle
      ? {
          solved: details.solved ?? reason === "solved",
          movesRemaining:
            details.movesRemaining ?? Math.max(0, puzzle.maxMoves - streak),
        }
      : {};
    const solution = puzzle ? await this.revealSolution(run) : undefined;
    const extra = {
      ...puzzleDetails,
      ...(solution ? { solution } : {}),
    };

    if (entry.endRecorded) {
      await this.deps.persistence.deleteRun(run.roomId);
      return {
        success: moveAccepted,
        message,
        streak,
        ended: true,
        endReason: reason,
        ...extra,
      };
    }
    entry.endRecorded = true;

    const runMode: SoloMode = puzzle?.puzzleDate
      ? "daily"
      : puzzle
        ? "puzzle"
        : "streak";

    if (puzzle?.puzzleDate) {
      await this.deps.solo
        .saveDailyResult({
          userId: run.userId,
          puzzleDate: puzzle.puzzleDate,
          solved: puzzleDetails.solved === true,
          movesUsed: streak,
        })
        .catch((error) =>
          console.error(
            `[SoloEngine] Failed to record daily result ${run.roomId}:`,
            error,
          ),
        );
    }

    try {
      const result = await this.deps.solo.recordSoloRun({
        userId: run.userId,
        displayName: run.displayName,
        streakCount: streak,
        endReason: reason,
        startedAt: entry.startedAt,
        mode: runMode,
      });
      await this.deps.persistence.deleteRun(run.roomId);
      return {
        success: moveAccepted,
        message,
        streak,
        ended: true,
        endReason: reason,
        ...extra,
        ...(puzzle
          ? {}
          : { personalBest: result.bestStreak, isNewBest: result.isNewBest }),
      };
    } catch (error) {
      console.error(`[SoloEngine] Failed to record run ${run.roomId}:`, error);
      await this.deps.persistence.deleteRun(run.roomId);
      return {
        success: moveAccepted,
        message,
        streak,
        ended: true,
        endReason: reason,
        ...extra,
        ...(puzzle ? {} : { personalBest: streak, isNewBest: false }),
      };
    }
  }

  private async revealSolution(
    run: SoloRunState,
  ): Promise<Player[] | undefined> {
    const puzzle = run.puzzle;
    const startId = run.startingPlayer?.id;
    if (!puzzle || startId === undefined) return undefined;

    try {
      const path = await this.deps.solver.shortestPath(
        startId,
        puzzle.targetPlayer.id,
        {
          maxHops: puzzle.maxMoves,
          seasonYearMin: run.seasonYearMin,
          seasonYearMax: run.seasonYearMax,
        },
      );
      if (!path) return undefined;

      const players = await Promise.all(
        path.map((id) => this.deps.players.getPlayerById(id)),
      );
      return players.filter((player): player is Player => player !== null);
    } catch (error) {
      console.error(
        `[SoloEngine] Failed to compute solution for ${run.roomId}:`,
        error,
      );
      return undefined;
    }
  }
}
