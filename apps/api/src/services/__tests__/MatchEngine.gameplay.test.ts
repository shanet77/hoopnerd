import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { MatchEngine } from "../match/MatchEngine";
import type { Player, GameRoomState } from "@repo/types";
import {
  buildActiveRoom,
  createMockRepo,
  rosterLookup,
  PREVIOUS_PLAYER,
  createTestEngine,
  makePlayer,
  RecordingSink,
  setPreviousPlayer,
  type Mockify,
} from "./harness";

describe("MatchEngine gameplay", () => {
  let engine: MatchEngine;
  let sink: RecordingSink;
  let mockRepo: Mockify<any>;
  let clock: number;

  beforeEach(() => {
    vi.useFakeTimers();
    sink = new RecordingSink();
    clock = 1_000_000;

    mockRepo = createMockRepo();

    engine = createTestEngine({ repo: mockRepo, sink, now: () => clock });
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  describe("start", () => {
    it("tells waiting rooms how long each turn lasts", () => {
      const room = engine.createRoom("ROOM1");

      expect(room.turnDurationMs).toBe(25000);
      expect(room.turnDeadline).toBeUndefined();
    });

    it("should not start game with fewer than 2 players", async () => {
      engine.createRoom("ROOM1");
      const room = engine.getRoom("ROOM1")!;
      room.players.push({ id: 1, name: "Player1", position: "G" } as Player);

      const result = await engine.start("ROOM1");

      expect(result).toBe(false);
      expect(room.gameStarted).toBe(false);
    });

    it("should not start already started game", async () => {
      engine.createRoom("ROOM1");
      const room = engine.getRoom("ROOM1")!;
      room.players.push({ id: 1, name: "Player1", position: "G" } as Player);
      room.players.push({ id: 2, name: "Player2", position: "F" } as Player);
      room.gameStarted = true;

      const result = await engine.start("ROOM1");

      expect(result).toBe(false);
    });

    it("should start game and emit event", async () => {
      const startingPlayer = {
        id: 100,
        name: "Tim Duncan",
        position: "PF",
      } as Player;
      mockRepo.getRandomTopScorer.mockResolvedValue(startingPlayer);

      engine.createRoom("ROOM1");
      const room = engine.getRoom("ROOM1")!;
      room.players.push({ id: 1, name: "Player1", position: "G" } as Player);
      room.players.push({ id: 2, name: "Player2", position: "F" } as Player);

      const result = await engine.start("ROOM1");

      expect(result).toBe(true);
      expect(room.gameStarted).toBe(true);
      expect(room.startingPlayer).toEqual(startingPlayer);
      expect(room.lastConnectedPlayer).toEqual(startingPlayer);
      expect(sink.last("game_started")?.payload).toEqual(room);
    });

    it("sends the turn deadline with the started game", async () => {
      mockRepo.getRandomTopScorer.mockResolvedValue(makePlayer({ id: 100 }));

      engine.createRoom("ROOM1");
      const room = engine.getRoom("ROOM1")!;
      room.players.push(makePlayer({ id: 1 }));
      room.players.push(makePlayer({ id: 2, name: "Player2" }));

      await engine.start("ROOM1");

      expect(sink.last("game_started")?.payload).toMatchObject({
        turnDurationMs: 25000,
        turnDeadline: clock + 25000,
      });
    });

    it("should handle failure to get starting player", async () => {
      mockRepo.getRandomTopScorer.mockResolvedValue(null);

      engine.createRoom("ROOM1");
      const room = engine.getRoom("ROOM1")!;
      room.players.push({ id: 1, name: "Player1", position: "G" } as Player);
      room.players.push({ id: 2, name: "Player2", position: "F" } as Player);

      const result = await engine.start("ROOM1");

      expect(result).toBe(false);
      expect(room.gameStarted).toBe(false);
      expect(sink.last("game_error")?.payload).toBe(
        "No players available to start the game.",
      );
    });

    it("should set random starting player index", async () => {
      mockRepo.getRandomTopScorer.mockResolvedValue({
        id: 1,
        name: "Test",
        position: "F",
      });
      vi.spyOn(Math, "random").mockReturnValue(0.5);

      engine.createRoom("ROOM1");
      const room = engine.getRoom("ROOM1")!;
      room.players.push({ id: 1, name: "Player1", position: "G" } as Player);
      room.players.push({ id: 2, name: "Player2", position: "F" } as Player);

      await engine.start("ROOM1");

      expect(room.currentPlayerIndex).toBe(1);
    });
  });

  describe("game timeout", () => {
    it("should end game on turn timeout", async () => {
      mockRepo.getRandomTopScorer.mockResolvedValue({
        id: 99,
        name: "Test",
        position: "F",
      });

      engine.createRoom("ROOM1");
      const room = engine.getRoom("ROOM1")!;
      room.players.push({ id: 1, name: "Player1", position: "G" } as Player);
      room.players.push({ id: 2, name: "Player2", position: "F" } as Player);

      await engine.start("ROOM1");

      const currentIndex = room.currentPlayerIndex;
      const expectedWinnerId =
        room.players[(currentIndex + 1) % room.players.length].id;

      vi.advanceTimersByTime(25000);

      expect(room.gameCompleted).toBe(true);
      expect(room.winner?.id).toBe(expectedWinnerId);
      expect(sink.last("game_over")?.payload).toEqual({
        winner: room.winner,
        reason: "Opponent timed out.",
      });
    });

    it("should clear timeout on game end", async () => {
      mockRepo.getRandomTopScorer.mockResolvedValue({
        id: 1,
        name: "Test",
        position: "G",
      });

      engine.createRoom("ROOM1");
      const room = engine.getRoom("ROOM1")!;
      room.players.push({ id: 1, name: "Player1", position: "G" } as Player);
      room.players.push({ id: 2, name: "Player2", position: "F" } as Player);

      await engine.start("ROOM1");
      engine.forfeit("ROOM1", room.players[0], "Test end");

      vi.advanceTimersByTime(30000);

      expect(sink.of("game_over")).toHaveLength(1);
      expect(room.turnDeadline).toBeNull();
    });
  });

  describe("applyMove", () => {
    let room: GameRoomState;
    const newPlayer = makePlayer({
      id: 100,
      name: "NewPlayer",
      position: "C",
    });

    beforeEach(() => {
      room = buildActiveRoom(engine);
      mockRepo.getPlayerById.mockImplementation(
        rosterLookup([newPlayer, room.startingPlayer!]),
      );
    });

    it("should reject move if game not active", async () => {
      room.gameCompleted = true;

      const result = await engine.applyMove("ROOM1", 1, newPlayer);

      expect(result.success).toBe(false);
      expect(result.message).toBe("Game is not active.");
    });

    it("should reject move if game not initialized", async () => {
      room.startingPlayer = null;

      const result = await engine.applyMove("ROOM1", 1, newPlayer);

      expect(result.success).toBe(false);
      expect(result.message).toBe("Game not properly initialized.");
    });

    it("should reject move from non-existent player", async () => {
      const result = await engine.applyMove("ROOM1", 999, newPlayer);

      expect(result.success).toBe(false);
      expect(result.message).toBe("Player is not part of this room.");
    });

    it("should reject move when not player's turn", async () => {
      room.currentPlayerIndex = 1;

      const result = await engine.applyMove("ROOM1", 1, newPlayer);

      expect(result.success).toBe(false);
      expect(result.message).toBe("Not your turn.");
    });

    it("should reject move for already used player", async () => {
      room.moves.push({
        playerId: 100,
        playerName: "UsedPlayer",
        position: "C",
      });

      const result = await engine.applyMove("ROOM1", 1, {
        id: 100,
        name: "UsedPlayer",
        position: "C",
      } as Player);

      expect(result.success).toBe(false);
      expect(result.message).toContain("already used");
    });

    it("should reject the starting player as already used", async () => {
      const result = await engine.applyMove("ROOM1", 1, room.startingPlayer!);

      expect(result.success).toBe(false);
      expect(result.message).toContain("already used");
    });

    it("should reject invalid connection", async () => {
      mockRepo.validateMove.mockResolvedValue(false);
      setPreviousPlayer(room);

      const result = await engine.applyMove("ROOM1", 1, newPlayer);

      expect(result.success).toBe(false);
      expect(result.message).toContain("Invalid connection");
      expect(result.expectedPlayer).toBe("Previous");
      expect(result.errorPlayer).toBe("NewPlayer");
    });

    it("should accept valid move", async () => {
      setPreviousPlayer(room);

      const result = await engine.applyMove("ROOM1", 1, newPlayer);

      expect(result.success).toBe(true);
      expect(result.message).toContain("connected to chain");
      expect(room.moves).toHaveLength(1);
      expect(room.moves[0].playerId).toBe(100);
      expect(room.lastConnectedPlayer).toEqual(newPlayer);
    });

    it("should add connection details on valid move", async () => {
      const connectionDetails = {
        fromPlayer: PREVIOUS_PLAYER,
        toPlayer: newPlayer,
        teamName: "Spurs",
        seasonYear: 2005,
      };
      mockRepo.getConnectionDetails.mockResolvedValue(connectionDetails);
      setPreviousPlayer(room);

      await engine.applyMove("ROOM1", 1, newPlayer);

      expect(room.connections).toContainEqual(connectionDetails);
    });

    it("should emit move and turn events on success", async () => {
      setPreviousPlayer(room);

      await engine.applyMove("ROOM1", 1, newPlayer);

      expect(sink.last("move_submitted")?.payload.success).toBe(true);
      expect(sink.last("move_submitted")?.payload.roomState).toBe(room);
      expect(sink.of("room_updated")).toHaveLength(0);
      expect(room.currentPlayerIndex).toBe(1);
      expect(sink.last("turn_changed")?.payload).toEqual({
        player: room.players[1],
        turnDeadline: clock + 25000,
      });
    });

    it("moves the turn deadline to the next turn", async () => {
      setPreviousPlayer(room);
      clock += 7000;

      await engine.applyMove("ROOM1", 1, newPlayer);

      expect(room.turnDeadline).toBe(clock + 25000);
      expect(room.turnDurationMs).toBe(25000);
    });

    it("should emit a failed move without advancing the turn", async () => {
      mockRepo.validateMove.mockResolvedValue(false);
      setPreviousPlayer(room);

      await engine.applyMove("ROOM1", 1, newPlayer);

      expect(sink.last("move_submitted")?.payload.success).toBe(false);
      expect(sink.of("turn_changed")).toHaveLength(0);
      expect(room.currentPlayerIndex).toBe(0);
    });

    it("records the roster name instead of the submitted one", async () => {
      setPreviousPlayer(room);

      const result = await engine.applyMove("ROOM1", 1, {
        ...newPlayer,
        name: "Spoofed",
        position: "XX",
      });

      expect(result.message).toBe("NewPlayer connected to chain!");
      expect(room.moves[0]).toEqual({
        playerId: 100,
        playerName: "NewPlayer",
        position: "C",
      });
      expect(room.lastConnectedPlayer).toEqual(newPlayer);
    });

    it("does not store extra submitted fields in the room", async () => {
      setPreviousPlayer(room);

      await engine.applyMove("ROOM1", 1, {
        ...newPlayer,
        padding: "x".repeat(10_000),
      } as Player);

      expect(room.lastConnectedPlayer).toEqual(newPlayer);
      expect(JSON.stringify(room)).not.toContain("padding");
    });

    it.each([
      ["an id missing from the roster", { id: 12345 }],
      ["a non-numeric id", { id: "100" }],
      ["a missing id", {}],
    ])("rejects %s as an unknown player", async (_label, submitted) => {
      const result = await engine.applyMove(
        "ROOM1",
        1,
        submitted as unknown as Player,
      );

      expect(result.success).toBe(false);
      expect(result.message).toBe("Unknown player.");
      expect(room.moves).toHaveLength(0);
      expect(room.currentPlayerIndex).toBe(0);
    });

    it("rejects out-of-turn moves before checking the roster", async () => {
      room.currentPlayerIndex = 1;

      const result = await engine.applyMove("ROOM1", 1, { id: 12345 });

      expect(result.message).toBe("Not your turn.");
    });

    it("should handle starting move (no previous player)", async () => {
      room.lastConnectedPlayer = null;

      const result = await engine.applyMove("ROOM1", 1, newPlayer);

      expect(result.success).toBe(true);
      expect(result.message).toContain("connected to start");
    });

    it("records only one of two simultaneous submissions", async () => {
      setPreviousPlayer(room);

      const [first, second] = await Promise.all([
        engine.applyMove("ROOM1", 1, newPlayer),
        engine.applyMove("ROOM1", 1, newPlayer),
      ]);

      expect(first.success).toBe(true);
      expect(second.success).toBe(false);
      expect(second.message).toBe("Not your turn.");
      expect(room.moves).toHaveLength(1);
      expect(room.currentPlayerIndex).toBe(1);
      expect(sink.of("turn_changed")).toHaveLength(1);
    });

    it("rejects a move whose game ended while it was being validated", async () => {
      setPreviousPlayer(room);
      let finishValidation: (valid: boolean) => void = () => {};
      mockRepo.validateMove.mockReturnValue(
        new Promise<boolean>((resolve) => {
          finishValidation = resolve;
        }),
      );

      const pending = engine.applyMove("ROOM1", 1, newPlayer);
      await vi.waitFor(() => expect(mockRepo.validateMove).toHaveBeenCalled());
      engine.forfeit("ROOM1", room.players[1], "Opponent timed out.");
      finishValidation(true);
      const result = await pending;

      expect(result.success).toBe(false);
      expect(result.message).toBe("Game is not active.");
      expect(room.moves).toHaveLength(0);
      expect(room.lastConnectedPlayer).toEqual(PREVIOUS_PLAYER);
      expect(sink.of("turn_changed")).toHaveLength(0);
    });

    it("rejects a move whose room was replaced while it was being validated", async () => {
      setPreviousPlayer(room);
      let finishValidation: (valid: boolean) => void = () => {};
      mockRepo.validateMove.mockReturnValue(
        new Promise<boolean>((resolve) => {
          finishValidation = resolve;
        }),
      );

      const pending = engine.applyMove("ROOM1", 1, newPlayer);
      await vi.waitFor(() => expect(mockRepo.validateMove).toHaveBeenCalled());
      engine.removePlayer("ROOM1", 1, "left");
      engine.removePlayer("ROOM1", 2, "left");
      const replacement = buildActiveRoom(engine);
      finishValidation(true);
      const result = await pending;

      expect(result.success).toBe(false);
      expect(replacement.moves).toHaveLength(0);
      expect(replacement.currentPlayerIndex).toBe(0);
    });
  });

  describe("forfeit", () => {
    it("should mark game complete and emit event", () => {
      engine.createRoom("ROOM1");
      const room = engine.getRoom("ROOM1")!;
      room.players.push({ id: 1, name: "Player1", position: "G" } as Player);

      engine.forfeit("ROOM1", room.players[0], "Test ended");

      expect(room.gameCompleted).toBe(true);
      expect(room.winner?.id).toBe(1);
      expect(sink.last("game_over")?.payload).toEqual({
        winner: room.players[0],
        reason: "Test ended",
      });
    });

    it("should not end already completed game", () => {
      engine.createRoom("ROOM1");
      const room = engine.getRoom("ROOM1")!;
      room.gameCompleted = true;

      engine.forfeit("ROOM1", null, "Test");

      expect(sink.of("game_over")).toHaveLength(0);
    });

    it("should record stats on game end", async () => {
      mockRepo.recordGameStats.mockImplementation((room: any) => {
        room.statsRecorded = true;
      });

      engine.createRoom("ROOM1");
      const room = engine.getRoom("ROOM1")!;
      room.players.push({ id: 1, name: "Player1", position: "G" } as Player);
      room.moves.push({
        playerId: 100,
        playerName: "UsedPlayer1",
        position: "C",
      });
      room.connections.push({
        fromPlayer: { id: 1, name: "Player1", position: "G" },
        toPlayer: { id: 100, name: "UsedPlayer1", position: "C" },
        teamName: "Spurs",
        seasonYear: 2005,
      } as any);

      engine.forfeit("ROOM1", room.players[0], "Test ended");

      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();

      expect(mockRepo.recordGameStats).toHaveBeenCalled();
      expect(room.statsRecorded).toBe(true);
    }, 10000);

    it("should not record stats twice", async () => {
      mockRepo.recordGameStats.mockResolvedValue(undefined);

      engine.createRoom("ROOM1");
      const room = engine.getRoom("ROOM1")!;
      room.players.push({ id: 1, name: "Player1", position: "G" } as Player);

      engine.forfeit("ROOM1", room.players[0], "Test ended");
      engine.forfeit("ROOM1", room.players[0], "Test ended again");

      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();

      expect(mockRepo.recordGameStats).toHaveBeenCalledTimes(1);
    }, 10000);
  });
});
