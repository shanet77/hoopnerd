import type {
  Player,
  SoloEndReason,
  SoloMode,
  SoloRunState,
} from "@repo/types";
import { hasPlayerBeenUsed } from "../../serverUtils";
import { IdleSweeper } from "../persistence/IdleSweeper";
import { findRosterPlayer } from "../players/findRosterPlayer";
import { ConnectionSolver } from "../puzzle/ConnectionSolver";
import { DailyPuzzleService } from "../puzzle/DailyPuzzle";
import { PuzzleGenerator } from "../puzzle/PuzzleGenerator";
import type {
  DailyRunCreation,
  SoloEngineDependencies,
  SoloMoveOutcome,
  SoloRunEntry,
  SoloRunOutcome,
} from "./events";
import { SoloPersistence } from "./SoloPersistence";
import { SoloRunLifecycle } from "./SoloRunLifecycle";

export type {
  SoloEngineDependencies,
  SoloMoveOutcome,
  SoloRunOutcome,
} from "./events";
const DEFAULT_IDLE_TTL_MS = 2 * 60 * 60 * 1000;
const DEFAULT_SWEEP_INTERVAL_MS = 5 * 60 * 1000;

export class SoloEngine {
  private readonly runs = new Map<string, SoloRunEntry>();
  private readonly persistence: SoloPersistence;
  private readonly lifecycle: SoloRunLifecycle;
  private readonly sweeper: IdleSweeper<SoloRunEntry>;
  private readonly idleTtlMs: number;
  private readonly dailyPuzzle: DailyPuzzleService;

  constructor(private deps: SoloEngineDependencies) {
    this.idleTtlMs = deps.idleTtlMs ?? DEFAULT_IDLE_TTL_MS;
    this.persistence = new SoloPersistence(deps.gameStates, (runId) =>
      this.runs.get(runId),
    );
    const solver = deps.solver ?? new ConnectionSolver(deps.players);
    const puzzleGenerator =
      deps.puzzleGenerator ?? new PuzzleGenerator(deps.players, solver);
    this.dailyPuzzle =
      deps.dailyPuzzle ??
      new DailyPuzzleService(
        deps.players,
        deps.solo,
        puzzleGenerator,
        deps.dailyPuzzleOptions,
      );
    this.lifecycle = new SoloRunLifecycle({
      players: deps.players,
      solo: deps.solo,
      persistence: this.persistence,
      runs: this.runs,
      puzzleGenerator,
      solver,
    });
    const sweepIntervalMs = deps.sweepIntervalMs ?? DEFAULT_SWEEP_INTERVAL_MS;
    this.sweeper = new IdleSweeper({
      intervalMs: sweepIntervalMs,
      idleTtlMs: this.idleTtlMs,
      entries: () => this.runs.entries(),
      lastActivityAt: (_runId, entry) => entry.lastActivityAt,
      onEvict: (runId) => {
        this.runs.delete(runId);
        void this.persistence.deleteRun(runId);
      },
    });
  }

  async restore(): Promise<void> {
    await this.persistence.restore(
      { idleTtlMs: this.idleTtlMs, now: Date.now() },
      (runId, snapshot) => {
        this.runs.set(runId, {
          run: snapshot.run,
          startedAt: new Date(snapshot.startedAt),
          lastActivityAt: snapshot.lastActivityAt,
          endRecorded: snapshot.endRecorded,
          pending: false,
        });
      },
    );
  }

  create(
    userId: string,
    displayName: string,
    seasonYearMin?: number,
    seasonYearMax?: number,
    mode: SoloMode = "streak",
    maxMoves?: number,
  ): Promise<SoloRunState | null> {
    return this.lifecycle.create(
      userId,
      displayName,
      seasonYearMin,
      seasonYearMax,
      mode,
      maxMoves,
    );
  }

  async createDaily(
    userId: string,
    displayName: string,
  ): Promise<DailyRunCreation> {
    const puzzleDate = this.dailyPuzzle.getToday();
    const [existing, puzzleRecord] = await Promise.all([
      this.deps.solo.getDailyResult(userId, puzzleDate),
      this.deps.solo.getDailyPuzzle(puzzleDate),
    ]);
    if (existing) {
      return {
        kind: "already_played",
        result: {
          puzzleDate,
          solved: existing.solved,
          movesUsed: existing.movesUsed,
          ...(puzzleRecord ? { maxMoves: puzzleRecord.maxMoves } : {}),
        },
      };
    }

    const puzzle = await this.dailyPuzzle.getOrCreate(puzzleDate);
    if (!puzzle) return { kind: "unavailable" };

    const run = await this.lifecycle.createDaily(userId, displayName, puzzle);
    if (!run) return { kind: "unavailable" };
    return { kind: "created", run };
  }

  getRun(runId: string): SoloRunState | undefined {
    return this.runs.get(runId)?.run;
  }

  resumeRun(runId: string): SoloRunState | undefined {
    const entry = this.runs.get(runId);
    if (!entry) return undefined;
    entry.lastActivityAt = Date.now();
    void this.persistence.saveRun(runId);
    return entry.run;
  }

  async submitMove(
    runId: string,
    userId: string,
    submittedPlayer: Pick<Player, "id">,
  ): Promise<SoloMoveOutcome> {
    const entry = this.runs.get(runId);
    if (!entry) {
      return {
        success: false,
        message:
          "Run not found — it may have expired after a long idle period.",
      };
    }
    if (entry.run.userId !== userId) {
      return { success: false, message: "This run belongs to another player." };
    }
    if (entry.run.gameCompleted) {
      return { success: false, message: "This run has already ended." };
    }
    if (entry.pending) {
      return {
        success: false,
        message: "Still processing your previous move.",
      };
    }

    entry.pending = true;
    try {
      const connectedPlayer = await findRosterPlayer(
        this.deps.players,
        submittedPlayer,
      );
      if (!connectedPlayer) {
        return { success: false, message: "Unknown player." };
      }

      entry.lastActivityAt = Date.now();
      const run = entry.run;

      if (hasPlayerBeenUsed(run, connectedPlayer.id)) {
        return await this.lifecycle.endWithOutcome(
          entry,
          "repeat",
          `${connectedPlayer.name} was already used in this chain — run over!`,
          false,
        );
      }

      if (run.lastConnectedPlayer) {
        const isValidMove = await this.deps.players.validateMove(
          run.lastConnectedPlayer.id,
          connectedPlayer.id,
          run.seasonYearMin,
          run.seasonYearMax,
        );

        if (!isValidMove) {
          return await this.lifecycle.endWithOutcome(
            entry,
            "invalid",
            `${connectedPlayer.name} did not play with ${run.lastConnectedPlayer.name} — run over!`,
            false,
          );
        }

        const connection = await this.deps.players.getConnectionDetails(
          run.lastConnectedPlayer.id,
          connectedPlayer.id,
          run.seasonYearMin,
          run.seasonYearMax,
        );
        if (connection) {
          run.connections.push(connection);
        }
      }

      const move = {
        playerId: connectedPlayer.id,
        playerName: connectedPlayer.name,
        position: connectedPlayer.position,
      };
      run.moves.push(move);
      run.lastConnectedPlayer = connectedPlayer;
      const streak = run.moves.length;

      const usedPlayerIds = this.collectUsedPlayerIds(run);

      if (run.puzzle) {
        const movesRemaining = Math.max(
          0,
          run.puzzle.maxMoves - run.moves.length,
        );
        if (connectedPlayer.id === run.puzzle.targetPlayer.id) {
          return await this.lifecycle.endWithOutcome(
            entry,
            "solved",
            `Solved! You connected ${run.startingPlayer?.name} to ${run.puzzle.targetPlayer.name} in ${streak} moves.`,
            true,
            { solved: true, movesRemaining: 0 },
          );
        }
        if (movesRemaining === 0) {
          return await this.lifecycle.endWithOutcome(
            entry,
            "out_of_moves",
            `Out of moves — ${run.puzzle.targetPlayer.name} was the target.`,
            true,
            { solved: false, movesRemaining: 0 },
          );
        }

        const canContinue = await this.deps.players.hasAnyValidMove(
          connectedPlayer.id,
          usedPlayerIds,
          run.seasonYearMin,
          run.seasonYearMax,
        );
        if (!canContinue) {
          return await this.lifecycle.endWithOutcome(
            entry,
            "stuck",
            `No players left to connect to ${connectedPlayer.name} — run over!`,
            true,
            { solved: false, movesRemaining },
          );
        }

        await this.persistence.saveRun(runId);
        return {
          success: true,
          message: `${connectedPlayer.name} connected! ${movesRemaining} move${movesRemaining === 1 ? "" : "s"} left.`,
          move,
          connection: run.connections[run.connections.length - 1] ?? null,
          streak,
          movesRemaining,
          solved: false,
        };
      }

      const canContinue = await this.deps.players.hasAnyValidMove(
        connectedPlayer.id,
        usedPlayerIds,
        run.seasonYearMin,
        run.seasonYearMax,
      );

      if (!canContinue) {
        return await this.lifecycle.endWithOutcome(
          entry,
          "stuck",
          `No players left to connect to ${connectedPlayer.name} — run over!`,
          true,
        );
      }

      await this.persistence.saveRun(runId);
      return {
        success: true,
        message: `${connectedPlayer.name} connected! Streak: ${streak}.`,
        move,
        connection: run.connections[run.connections.length - 1] ?? null,
        streak,
      };
    } finally {
      entry.pending = false;
    }
  }

  async endRun(
    runId: string,
    userId: string,
    reason: SoloEndReason = "forfeit",
  ): Promise<SoloRunOutcome> {
    const entry = this.runs.get(runId);
    if (!entry) {
      return {
        success: false,
        message:
          "Run not found — it may have expired after a long idle period.",
        streak: 0,
      };
    }
    if (entry.run.userId !== userId) {
      return {
        success: false,
        message: "This run belongs to another player.",
        streak: 0,
      };
    }

    if (entry.run.gameCompleted) {
      const puzzle = entry.run.puzzle;
      return {
        success: true,
        message: "Run already ended.",
        streak: entry.run.moves.length,
        endReason: entry.run.endReason,
        ...(puzzle
          ? {
              solved: entry.run.endReason === "solved",
              movesRemaining: Math.max(
                0,
                puzzle.maxMoves - entry.run.moves.length,
              ),
            }
          : {}),
      };
    }

    const outcome = await this.lifecycle.endWithOutcome(
      entry,
      reason,
      entry.run.puzzle
        ? "Puzzle ended — here is one solution."
        : "Run ended — streak banked!",
      true,
    );
    return {
      success: true,
      message: outcome.message,
      streak: outcome.streak ?? 0,
      endReason: outcome.endReason,
      personalBest: outcome.personalBest,
      isNewBest: outcome.isNewBest,
      solved: outcome.solved,
      movesRemaining: outcome.movesRemaining,
      solution: outcome.solution,
    };
  }

  stop(): void {
    this.sweeper.stop();
  }

  private collectUsedPlayerIds(run: SoloRunState): number[] {
    const used = new Set<number>();
    if (run.startingPlayer) used.add(run.startingPlayer.id);
    for (const move of run.moves) used.add(move.playerId);
    return Array.from(used);
  }
}
