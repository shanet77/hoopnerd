import type {
  DailyPuzzleResult,
  Player,
  SoloEndReason,
  SoloRunState,
} from "@repo/types";
import type {
  GameStateRepository,
  PlayersRepository,
  SoloRepository,
} from "@repo/database";
import type { ConnectionSolver } from "../puzzle/ConnectionSolver";
import type {
  DailyPuzzleService,
  DailyPuzzleServiceOptions,
} from "../puzzle/DailyPuzzle";
import type { PuzzleGenerator } from "../puzzle/PuzzleGenerator";

export interface SoloMoveOutcome {
  success: boolean;
  message: string;
  move?: SoloRunState["moves"][number];
  connection?: SoloRunState["connections"][number] | null;
  streak?: number;
  ended?: boolean;
  endReason?: SoloEndReason;
  personalBest?: number;
  isNewBest?: boolean;
  movesRemaining?: number;
  solved?: boolean;
  solution?: Player[];
}

export interface SoloRunOutcome {
  success: boolean;
  message: string;
  streak: number;
  endReason?: SoloEndReason;
  personalBest?: number;
  isNewBest?: boolean;
  movesRemaining?: number;
  solved?: boolean;
  solution?: Player[];
}

export interface SoloRunEntry {
  run: SoloRunState;
  startedAt: Date;
  lastActivityAt: number;
  endRecorded: boolean;
  pending: boolean;
}

export type DailyRunCreation =
  | { kind: "created"; run: SoloRunState }
  | { kind: "already_played"; result: DailyPuzzleResult }
  | { kind: "unavailable" };

export interface SoloEngineDependencies {
  players: PlayersRepository;
  gameStates: GameStateRepository;
  solo: SoloRepository;
  idleTtlMs?: number;
  sweepIntervalMs?: number;
  puzzleGenerator?: PuzzleGenerator;
  solver?: ConnectionSolver;
  dailyPuzzle?: DailyPuzzleService;
  dailyPuzzleOptions?: DailyPuzzleServiceOptions;
}
