import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import type { Player } from "@repo/types";
import { SoloEngine } from "../solo/SoloEngine";

type Mockify<T> = { [K in keyof T]: ReturnType<typeof vi.fn> };

const starter: Player = { id: 1, name: "Start", position: "G" };
const middle: Player = { id: 2, name: "Middle", position: "F" };
const target: Player = { id: 3, name: "Target", position: "C" };
const side: Player = { id: 4, name: "Side", position: "F" };
const playersById = new Map(
  [starter, middle, target, side].map((p) => [p.id, p]),
);

describe("SoloEngine puzzle mode", () => {
  let engine: SoloEngine;
  let mockRepo: Mockify<any>;
  let puzzleGenerator: Mockify<any>;
  let solver: Mockify<any>;

  beforeEach(() => {
    vi.useFakeTimers();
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
    engine = new SoloEngine({
      players: mockRepo as any,
      gameStates: mockRepo as any,
      solo: mockRepo as any,
      puzzleGenerator: puzzleGenerator as any,
      solver: solver as any,
      idleTtlMs: 2 * 60 * 60 * 1000,
      sweepIntervalMs: 1000,
    });
  });

  afterEach(() => {
    engine.stop();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  const createPuzzle = (maxMoves = 5) =>
    engine.create("user-1", "Shane", undefined, undefined, "puzzle", maxMoves);

  it("creates a puzzle run with a target and move limit", async () => {
    const run = await createPuzzle(5);

    expect(run).not.toBeNull();
    expect(run?.startingPlayer).toEqual(starter);
    expect(run?.puzzle).toEqual({ targetPlayer: target, maxMoves: 5 });
    expect(puzzleGenerator.generate).toHaveBeenCalledWith(
      expect.objectContaining({ maxMoves: 5 }),
    );
    expect("par" in (run?.puzzle ?? {})).toBe(false);
  });

  it("returns null when no puzzle can be generated", async () => {
    puzzleGenerator.generate.mockResolvedValueOnce(null);

    await expect(createPuzzle()).resolves.toBeNull();
  });

  it("solves when the target is connected", async () => {
    const run = (await createPuzzle())!;

    await engine.submitMove(run.roomId, "user-1", middle);
    const outcome = await engine.submitMove(run.roomId, "user-1", target);

    expect(outcome.success).toBe(true);
    expect(outcome.ended).toBe(true);
    expect(outcome.endReason).toBe("solved");
    expect(outcome.solved).toBe(true);
    expect(outcome.movesRemaining).toBe(0);
    expect(outcome.solution).toEqual([starter, middle, target]);
    expect(mockRepo.recordSoloRun).toHaveBeenCalledWith(
      expect.objectContaining({ mode: "puzzle" }),
    );
    expect(outcome.personalBest).toBeUndefined();
    expect(outcome.isNewBest).toBeUndefined();
  });

  it("counts a solve on the final allowed move", async () => {
    const run = (await createPuzzle(2))!;

    const first = await engine.submitMove(run.roomId, "user-1", middle);
    expect(first.movesRemaining).toBe(1);

    const second = await engine.submitMove(run.roomId, "user-1", target);
    expect(second.endReason).toBe("solved");
  });

  it("ends with out_of_moves when the limit is reached", async () => {
    const run = (await createPuzzle(2))!;
    mockRepo.hasAnyValidMove.mockResolvedValue(true);

    await engine.submitMove(run.roomId, "user-1", middle);
    const outcome = await engine.submitMove(run.roomId, "user-1", side);

    expect(outcome.ended).toBe(true);
    expect(outcome.endReason).toBe("out_of_moves");
    expect(outcome.solved).toBe(false);
    expect(outcome.movesRemaining).toBe(0);
  });

  it("reports remaining moves after a non-terminal move", async () => {
    const run = (await createPuzzle(5))!;

    const outcome = await engine.submitMove(run.roomId, "user-1", middle);

    expect(outcome.success).toBe(true);
    expect(outcome.ended).toBeUndefined();
    expect(outcome.movesRemaining).toBe(4);
    expect(outcome.solved).toBe(false);
  });

  it("ends with stuck when the chain dead-ends in puzzle mode", async () => {
    const run = (await createPuzzle(5))!;
    mockRepo.hasAnyValidMove.mockResolvedValue(false);

    const outcome = await engine.submitMove(run.roomId, "user-1", middle);

    expect(outcome.endReason).toBe("stuck");
    expect(outcome.solved).toBe(false);
    expect(outcome.movesRemaining).toBe(4);
  });

  it("keeps puzzle details on invalid moves", async () => {
    const run = (await createPuzzle(5))!;
    mockRepo.validateMove.mockResolvedValue(false);

    const outcome = await engine.submitMove(run.roomId, "user-1", middle);

    expect(outcome.endReason).toBe("invalid");
    expect(outcome.solved).toBe(false);
    expect(outcome.movesRemaining).toBe(5);
  });

  it("reveals a solution when the player gives up", async () => {
    const run = (await createPuzzle(5))!;
    await engine.submitMove(run.roomId, "user-1", middle);

    const outcome = await engine.endRun(run.roomId, "user-1");

    expect(outcome.endReason).toBe("forfeit");
    expect(outcome.solved).toBe(false);
    expect(outcome.movesRemaining).toBe(4);
    expect(outcome.solution).toEqual([starter, middle, target]);
  });

  it("persists the puzzle spec so runs can resume", async () => {
    const run = (await createPuzzle(4))!;
    const calls = mockRepo.saveGameState.mock.calls;
    const snapshot = calls[calls.length - 1][2];

    expect(snapshot.run.puzzle).toEqual({ targetPlayer: target, maxMoves: 4 });

    mockRepo.loadGameStates.mockResolvedValue([
      { id: run.roomId, state: snapshot, updatedAt: new Date() },
    ]);
    const restored = new SoloEngine({
      players: mockRepo as any,
      gameStates: mockRepo as any,
      solo: mockRepo as any,
      puzzleGenerator: puzzleGenerator as any,
      solver: solver as any,
      idleTtlMs: 2 * 60 * 60 * 1000,
      sweepIntervalMs: 1000,
    });
    await restored.restore();

    expect(restored.getRun(run.roomId)?.puzzle).toEqual({
      targetPlayer: target,
      maxMoves: 4,
    });
    restored.stop();
  });
});
