import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import type { Player } from "@repo/types";
import type { DailyPuzzleRecord } from "@repo/database";
import { SoloEngine } from "../solo/SoloEngine";

type Mockify<T> = { [K in keyof T]: ReturnType<typeof vi.fn> };

const starter: Player = { id: 1, name: "Start", position: "G" };
const middle: Player = { id: 2, name: "Middle", position: "F" };
const target: Player = { id: 3, name: "Target", position: "C" };
const side: Player = { id: 4, name: "Side", position: "F" };
const playersById = new Map(
  [starter, middle, target, side].map((player) => [player.id, player]),
);

describe("SoloEngine daily mode", () => {
  let engine: SoloEngine;
  let mockRepo: Mockify<any>;
  let puzzleGenerator: Mockify<any>;
  let solver: Mockify<any>;
  let dailyStore: Map<string, DailyPuzzleRecord>;

  const buildEngine = () =>
    new SoloEngine({
      players: mockRepo as any,
      gameStates: mockRepo as any,
      solo: mockRepo as any,
      puzzleGenerator: puzzleGenerator as any,
      solver: solver as any,
      idleTtlMs: 2 * 60 * 60 * 1000,
      sweepIntervalMs: 1000,
    });

  beforeEach(() => {
    vi.useFakeTimers();
    delete process.env.DAILY_PUZZLE_MAX_MOVES;
    dailyStore = new Map();
    mockRepo = {
      getRandomTopScorer: vi.fn().mockResolvedValue(starter),
      validateMove: vi.fn().mockResolvedValue(true),
      getConnectionDetails: vi.fn().mockResolvedValue(null),
      hasAnyValidMove: vi.fn().mockResolvedValue(true),
      getPlayerById: vi.fn((id: number) => playersById.get(id) ?? null),
      recordSoloRun: vi
        .fn()
        .mockResolvedValue({ bestStreak: 5, isNewBest: true }),
      saveGameState: vi.fn().mockResolvedValue(undefined),
      loadGameStates: vi.fn().mockResolvedValue([]),
      deleteGameState: vi.fn().mockResolvedValue(undefined),
      getDailyPuzzle: vi.fn(
        async (date: string) => dailyStore.get(date) ?? null,
      ),
      saveDailyPuzzle: vi.fn(async (record: DailyPuzzleRecord) => {
        const existing = dailyStore.get(record.puzzleDate);
        if (existing) return existing;
        dailyStore.set(record.puzzleDate, record);
        return record;
      }),
      getDailyResult: vi.fn().mockResolvedValue(null),
      saveDailyResult: vi.fn().mockResolvedValue(undefined),
    };
    puzzleGenerator = {
      generate: vi.fn().mockResolvedValue({
        startPlayer: starter,
        targetPlayer: target,
        par: 2,
      }),
    };
    solver = {
      shortestPath: vi.fn().mockResolvedValue([1, 2, 3]),
    };
    engine = buildEngine();
  });

  afterEach(() => {
    engine.stop();
    delete process.env.DAILY_PUZZLE_MAX_MOVES;
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("creates a run from the canonical daily puzzle", async () => {
    const creation = await engine.createDaily("user-1", "Shane");

    expect(creation.kind).toBe("created");
    if (creation.kind !== "created") return;
    expect(creation.run.startingPlayer).toEqual(starter);
    expect(creation.run.puzzle).toMatchObject({
      targetPlayer: target,
      maxMoves: 5,
    });
    expect(creation.run.puzzle?.puzzleDate).toBeDefined();
    expect(creation.run.seasonYearMin).toBe(2010);
    expect(creation.run.seasonYearMax).toBe(2026);
  });

  it("gives every player the same puzzle for the day", async () => {
    const first = await engine.createDaily("user-1", "Shane");
    const second = await engine.createDaily("user-2", "Alex");

    if (first.kind !== "created" || second.kind !== "created") {
      throw new Error("expected created runs");
    }
    expect(first.run.puzzle?.puzzleDate).toBe(second.run.puzzle?.puzzleDate);
    expect(first.run.startingPlayer).toEqual(second.run.startingPlayer);
    expect(first.run.puzzle?.targetPlayer).toEqual(
      second.run.puzzle?.targetPlayer,
    );
    expect(puzzleGenerator.generate).toHaveBeenCalledTimes(1);
  });

  it("reports an already-played puzzle instead of creating a run", async () => {
    mockRepo.getDailyResult.mockResolvedValue({
      userId: "user-1",
      puzzleDate: "2026-01-01",
      solved: true,
      movesUsed: 2,
    });

    const creation = await engine.createDaily("user-1", "Shane");

    expect(creation).toEqual({
      kind: "already_played",
      result: {
        puzzleDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        solved: true,
        movesUsed: 2,
      },
    });
  });

  it("includes the puzzle's move limit in an already-played result", async () => {
    const first = await engine.createDaily("user-1", "Shane");
    if (first.kind !== "created") throw new Error("expected created run");
    mockRepo.getDailyResult.mockResolvedValue({
      userId: "user-2",
      puzzleDate: first.run.puzzle?.puzzleDate,
      solved: false,
      movesUsed: 5,
    });

    const creation = await engine.createDaily("user-2", "Alex");

    expect(creation).toEqual({
      kind: "already_played",
      result: {
        puzzleDate: first.run.puzzle?.puzzleDate,
        solved: false,
        movesUsed: 5,
        maxMoves: 5,
      },
    });
  });

  it("records the daily result when the puzzle is solved", async () => {
    const creation = await engine.createDaily("user-1", "Shane");
    if (creation.kind !== "created") throw new Error("expected created run");

    const run = creation.run;
    const puzzleDate = run.puzzle!.puzzleDate;
    await engine.submitMove(run.roomId, "user-1", middle);
    const outcome = await engine.submitMove(run.roomId, "user-1", target);

    expect(outcome.endReason).toBe("solved");
    expect(mockRepo.saveDailyResult).toHaveBeenCalledWith({
      userId: "user-1",
      puzzleDate,
      solved: true,
      movesUsed: 2,
    });
    expect(mockRepo.recordSoloRun).toHaveBeenCalledWith(
      expect.objectContaining({ mode: "daily" }),
    );
  });

  it("records a failed daily result when out of moves", async () => {
    process.env.DAILY_PUZZLE_MAX_MOVES = "2";
    engine.stop();
    engine = buildEngine();

    const creation = await engine.createDaily("user-1", "Shane");
    if (creation.kind !== "created") throw new Error("expected created run");

    const run = creation.run;
    await engine.submitMove(run.roomId, "user-1", middle);
    await engine.submitMove(run.roomId, "user-1", side);

    expect(mockRepo.saveDailyResult).toHaveBeenCalledWith(
      expect.objectContaining({ solved: false, movesUsed: 2 }),
    );
  });
});
