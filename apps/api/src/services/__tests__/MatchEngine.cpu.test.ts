import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  createMockRepo,
  createTestEngine,
  RecordingSink,
  type Mockify,
} from "./harness";

describe("MatchEngine CPU turns", () => {
  let sink: RecordingSink;
  let mockRepo: Mockify<any>;

  beforeEach(() => {
    vi.useFakeTimers();
    sink = new RecordingSink();

    mockRepo = createMockRepo([
      { id: 777, name: "BotPick", position: "C" },
      { id: 778, name: "HumanPick", position: "G" },
      { id: 779, name: "BotPick2", position: "C" },
    ]);
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  describe("CPU turns", () => {
    const cpuEngine = {
      getBestMove: vi.fn(),
    };

    const setupCpuGame = async () => {
      mockRepo.getRandomTopScorer.mockResolvedValue({
        id: 500,
        name: "Starter",
        position: "C",
      });
      const cpuMatchEngine = createTestEngine({
        repo: mockRepo,
        sink,
        cpuEngine,
      });
      // Math.random drives both starting index (>= .5 → CPU) and delay.
      vi.spyOn(Math, "random").mockReturnValue(0.9);
      const created = cpuMatchEngine.createCpuGame(
        "CPUROOM",
        "Human",
        "easy",
        "sock-1",
      );
      await cpuMatchEngine.start("CPUROOM");
      return { cpuMatchEngine, created };
    };

    it("drives a CPU turn and returns control to the human", async () => {
      cpuEngine.getBestMove.mockResolvedValue({
        id: 777,
        name: "BotPick",
        position: "C",
      });
      const { created } = await setupCpuGame();
      const { room } = created;

      expect(room.currentPlayerIndex).toBe(1);
      expect(room.turnDeadline).toBeNull();

      await vi.advanceTimersByTimeAsync(2500);

      expect(cpuEngine.getBestMove).toHaveBeenCalledTimes(1);
      expect(sink.of("cpu_thinking")).toHaveLength(1);
      expect(room.moves).toHaveLength(1);
      expect(room.moves[0].playerId).toBe(777);
      expect(room.currentPlayerIndex).toBe(0);
      expect(room.turnDeadline).toEqual(expect.any(Number));
    });

    it("plays its opening move quickly", async () => {
      cpuEngine.getBestMove.mockResolvedValue({
        id: 777,
        name: "BotPick",
        position: "C",
      });
      const { created } = await setupCpuGame();

      // random 0.9 → 200 + 0.9 * 200 = 380ms
      await vi.advanceTimersByTimeAsync(400);

      expect(created.room.moves).toHaveLength(1);
    });

    it("keeps the longer thinking delay after the opening move", async () => {
      cpuEngine.getBestMove
        .mockResolvedValueOnce({ id: 777, name: "BotPick", position: "C" })
        .mockResolvedValueOnce({ id: 779, name: "BotPick2", position: "C" });
      const { cpuMatchEngine, created } = await setupCpuGame();
      const { room, humanPlayer } = created;
      await vi.advanceTimersByTimeAsync(400);

      await cpuMatchEngine.applyMove("CPUROOM", humanPlayer.id, {
        id: 778,
        name: "HumanPick",
        position: "G",
      });
      expect(room.moves).toHaveLength(2);

      // random 0.9 → 800 + 0.9 * 1200 = 1880ms
      await vi.advanceTimersByTimeAsync(400);
      expect(room.moves).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(1500);
      expect(room.moves).toHaveLength(3);
    });

    it("forfeits to the human when the CPU has no valid moves", async () => {
      cpuEngine.getBestMove.mockResolvedValue(null);
      const { created } = await setupCpuGame();
      const { room } = created;

      await vi.advanceTimersByTimeAsync(2500);

      expect(room.gameCompleted).toBe(true);
      expect(room.winner?.id).toBe(room.players[0].id);
      expect(sink.last("game_over")?.payload.reason).toContain(
        "no valid moves",
      );
    });
  });
});
