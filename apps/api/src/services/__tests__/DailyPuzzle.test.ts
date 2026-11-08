import { describe, expect, it } from "vitest";
import type { Player } from "@repo/types";
import type {
  DailyPuzzleRecord,
  DailyResultRecord,
  PlayersRepository,
  SoloRepository,
} from "@repo/database";
import { DailyPuzzleService, getDailyPuzzleDate } from "../puzzle/DailyPuzzle";

const start: Player = { id: 1, name: "Start", position: "G" };
const target: Player = { id: 2, name: "Target", position: "F" };
const playersById = new Map<number, Player>([
  [start.id, start],
  [target.id, target],
]);

class FakeSolo {
  puzzles = new Map<string, DailyPuzzleRecord>();
  results = new Map<string, DailyResultRecord>();

  async getDailyPuzzle(puzzleDate: string) {
    return this.puzzles.get(puzzleDate) ?? null;
  }

  async saveDailyPuzzle(record: DailyPuzzleRecord) {
    const existing = this.puzzles.get(record.puzzleDate);
    if (existing) return existing;
    this.puzzles.set(record.puzzleDate, record);
    return record;
  }

  async getDailyResult(userId: string, puzzleDate: string) {
    return this.results.get(`${userId}|${puzzleDate}`) ?? null;
  }

  async saveDailyResult(record: DailyResultRecord) {
    this.results.set(`${record.userId}|${record.puzzleDate}`, record);
  }

  asRepo(): SoloRepository {
    return this as unknown as SoloRepository;
  }
}

class FakePlayers {
  async getPlayerById(id: number) {
    return playersById.get(id) ?? null;
  }

  asRepo(): PlayersRepository {
    return this as unknown as PlayersRepository;
  }
}

const makeGenerator = () => ({
  generate: async () => ({
    startPlayer: start,
    targetPlayer: target,
    par: 2,
  }),
});

describe("getDailyPuzzleDate", () => {
  it("resolves the calendar date in the given timezone", () => {
    const lateNightUtc = new Date("2026-01-01T04:30:00Z");
    expect(getDailyPuzzleDate(lateNightUtc, "America/New_York")).toBe(
      "2025-12-31",
    );
    expect(getDailyPuzzleDate(lateNightUtc, "UTC")).toBe("2026-01-01");
  });
});

describe("DailyPuzzleService", () => {
  it("generates and persists the puzzle for a date", async () => {
    const solo = new FakeSolo();
    const service = new DailyPuzzleService(
      new FakePlayers().asRepo(),
      solo.asRepo(),
      makeGenerator() as never,
    );

    const puzzle = await service.getOrCreate("2026-01-01");

    expect(puzzle).toEqual({
      puzzleDate: "2026-01-01",
      startPlayer: start,
      targetPlayer: target,
      par: 2,
      maxMoves: 5,
      seasonYearMin: 2010,
      seasonYearMax: 2026,
    });
    expect(solo.puzzles.get("2026-01-01")).toMatchObject({
      startPlayerId: 1,
      targetPlayerId: 2,
      maxMoves: 5,
    });
  });

  it("generates within the 2010s-onwards season range", async () => {
    const solo = new FakeSolo();
    const generateCalls: unknown[] = [];
    const capturing = {
      generate: async (options: unknown) => {
        generateCalls.push(options);
        return { startPlayer: start, targetPlayer: target, par: 2 };
      },
    };
    const service = new DailyPuzzleService(
      new FakePlayers().asRepo(),
      solo.asRepo(),
      capturing as never,
    );

    await service.getOrCreate("2026-01-01");

    expect(generateCalls[0]).toMatchObject({
      seasonYearMin: 2010,
      seasonYearMax: 2026,
    });
  });

  it("returns the stored puzzle without regenerating", async () => {
    const solo = new FakeSolo();
    const generator = makeGenerator();
    let calls = 0;
    const counted = {
      generate: (...args: Parameters<typeof generator.generate>) => {
        calls++;
        return generator.generate(...args);
      },
    };
    const service = new DailyPuzzleService(
      new FakePlayers().asRepo(),
      solo.asRepo(),
      counted as never,
    );

    const first = await service.getOrCreate("2026-01-01");
    const second = await service.getOrCreate("2026-01-01");

    expect(second).toEqual(first);
    expect(calls).toBe(1);
  });

  it("converges on one puzzle when generated concurrently", async () => {
    const solo = new FakeSolo();
    const service = new DailyPuzzleService(
      new FakePlayers().asRepo(),
      solo.asRepo(),
      makeGenerator() as never,
    );

    const [a, b] = await Promise.all([
      service.getOrCreate("2026-01-02"),
      service.getOrCreate("2026-01-02"),
    ]);

    expect(a).toEqual(b);
  });
});
