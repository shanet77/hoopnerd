import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { GameRoomState } from "@repo/types";
import { MatchEngine } from "../match/MatchEngine";
import {
  buildActiveRoom,
  createMockRepo,
  createTestEngine,
  makePlayer,
  RecordingSink,
  type Mockify,
} from "./harness";

describe("MatchEngine rematch", () => {
  let engine: MatchEngine;
  let sink: RecordingSink;
  let mockRepo: Mockify<any>;
  let room: GameRoomState;
  let recordedMoveCounts: number[];
  const nextStarter = makePlayer({ id: 300, name: "Next Starter", position: "C" });

  beforeEach(() => {
    vi.useFakeTimers();
    sink = new RecordingSink();
    recordedMoveCounts = [];
    mockRepo = createMockRepo();
    mockRepo.getRandomTopScorer.mockResolvedValue(nextStarter);
    mockRepo.recordGameStats.mockImplementation(async (recorded: GameRoomState) => {
      recordedMoveCounts.push(recorded.moves.length);
    });
    engine = createTestEngine({ repo: mockRepo, sink });
    room = buildActiveRoom(engine);
    room.connections.push({
      fromPlayer: room.startingPlayer!,
      toPlayer: makePlayer({ id: 100, name: "Linked" }),
    });
    room.moves.push({ playerId: 100, playerName: "Linked", position: "G" });
    engine.forfeit("ROOM1", room.players[0], "Opponent timed out.");
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("marks the first player ready and tells the room", async () => {
    const started = await engine.requestRematch("ROOM1", 1);

    expect(started).toBe(false);
    expect(room.rematchReadyIds).toEqual([1]);
    expect(room.gameCompleted).toBe(true);
    expect(sink.last("room_updated")?.payload).toBe(room);
  });

  it("ignores repeat requests from the same player", async () => {
    await engine.requestRematch("ROOM1", 1);
    await engine.requestRematch("ROOM1", 1);

    expect(room.rematchReadyIds).toEqual([1]);
    expect(sink.of("game_started")).toHaveLength(0);
  });

  it("starts a fresh game in the same room once everyone is ready", async () => {
    await engine.requestRematch("ROOM1", 1);
    const started = await engine.requestRematch("ROOM1", 2);

    expect(started).toBe(true);
    expect(sink.of("game_started")).toHaveLength(1);
    expect(room).toMatchObject({
      gameStarted: true,
      gameCompleted: false,
      winner: null,
      startingPlayer: nextStarter,
      lastConnectedPlayer: nextStarter,
      moves: [],
      connections: [],
      rematchReadyIds: [],
    });
    expect(room.players.map((player) => player.id)).toEqual([1, 2]);
  });

  it("records stats for the finished game, and the rematch can record its own", async () => {
    await engine.requestRematch("ROOM1", 1);
    await engine.requestRematch("ROOM1", 2);

    expect(recordedMoveCounts).toEqual([1]);
    expect(room.statsRecorded).toBe(false);
  });

  it("keeps the rematch snapshot when the old game's cleanup finishes late", async () => {
    let finishStats: () => void = () => {};
    mockRepo.recordGameStats.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishStats = resolve;
      }),
    );
    const lateRoom = buildActiveRoom(engine, "ROOM2");
    engine.forfeit("ROOM2", lateRoom.players[0], "Opponent timed out.");
    await engine.requestRematch("ROOM2", 1);
    await engine.requestRematch("ROOM2", 2);
    mockRepo.deleteGameState.mockClear();

    finishStats();
    for (let tick = 0; tick < 10; tick += 1) {
      await Promise.resolve();
    }

    expect(mockRepo.deleteGameState).not.toHaveBeenCalledWith("match", "ROOM2");
  });

  it("rejects requests before the game is over", async () => {
    const liveRoom = buildActiveRoom(engine, "LIVE");

    const started = await engine.requestRematch("LIVE", 1);

    expect(started).toBe(false);
    expect(liveRoom.rematchReadyIds).toBeUndefined();
  });

  it("rejects requests from players outside the room", async () => {
    await engine.requestRematch("ROOM1", 999);

    expect(room.rematchReadyIds).toBeUndefined();
  });

  it("does not offer rematches in CPU rooms", async () => {
    room.players[1].isCpu = true;

    const started = await engine.requestRematch("ROOM1", 1);

    expect(started).toBe(false);
    expect(room.rematchReadyIds).toBeUndefined();
  });

  it("drops a leaving player from the ready list without starting alone", async () => {
    await engine.requestRematch("ROOM1", 2);

    engine.removePlayer("ROOM1", 2, "left");

    expect(room.rematchReadyIds).toEqual([]);
    expect(sink.of("game_started")).toHaveLength(0);
  });

  it("starts once the only unready player leaves a bigger room", async () => {
    room.players.push(makePlayer({ id: 3, name: "Player3" }));
    await engine.requestRematch("ROOM1", 1);
    await engine.requestRematch("ROOM1", 2);

    engine.removePlayer("ROOM1", 3, "left");
    await vi.waitFor(() => expect(sink.of("game_started")).toHaveLength(1));

    expect(room.players.map((player) => player.id)).toEqual([1, 2]);
  });
});
