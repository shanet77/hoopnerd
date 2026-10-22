import { describe, expect, it } from "vitest";
import type { Player } from "@repo/types";
import type { PlayersRepository } from "@repo/database";
import { ConnectionSolver } from "../puzzle/ConnectionSolver";
import { PuzzleGenerator } from "../puzzle/PuzzleGenerator";

interface Edge {
  id: number;
  season: number;
}

const edge = (id: number, season = 2020): Edge => ({ id, season });

const makePlayer = (id: number): Player => ({
  id,
  name: `Player ${id}`,
  position: "G",
});

class FakePlayers {
  constructor(
    private readonly edges: Map<number, Edge[]>,
    private readonly topScorers: number[] = [1],
  ) {}

  async getTeammateIds(
    playerId: number,
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<number[]> {
    return (this.edges.get(playerId) ?? [])
      .filter(
        (candidate) =>
          seasonYearMin === undefined ||
          seasonYearMax === undefined ||
          (candidate.season >= seasonYearMin &&
            candidate.season <= seasonYearMax),
      )
      .map((candidate) => candidate.id);
  }

  async getPlayerById(id: number): Promise<Player | null> {
    return this.edges.has(id) ? makePlayer(id) : null;
  }

  async getRandomTopScorer(): Promise<Player | null> {
    const id = this.topScorers[0];
    return this.edges.has(id) ? makePlayer(id) : null;
  }

  asRepo(): PlayersRepository {
    return this as unknown as PlayersRepository;
  }
}

const chainGraph = (): FakePlayers =>
  new FakePlayers(
    new Map([
      [1, [edge(2)]],
      [2, [edge(1), edge(3)]],
      [3, [edge(2), edge(4)]],
      [4, [edge(3), edge(5)]],
      [5, [edge(4)]],
    ]),
  );

describe("PuzzleGenerator", () => {
  it("generates a solvable puzzle within the move limit", async () => {
    const repo = chainGraph();
    const solver = new ConnectionSolver(repo.asRepo());
    const generator = new PuzzleGenerator(repo.asRepo(), solver);

    const puzzle = await generator.generate({ maxMoves: 5 });

    expect(puzzle).not.toBeNull();
    expect(puzzle!.startPlayer.id).toBe(1);
    expect(puzzle!.par).toBeGreaterThanOrEqual(2);
    expect(puzzle!.par).toBeLessThanOrEqual(5);
    expect(
      await solver.distance(puzzle!.startPlayer.id, puzzle!.targetPlayer.id),
    ).toBe(puzzle!.par);
  });

  it("prefers targets at the difficulty band when available", async () => {
    const repo = chainGraph();
    const solver = new ConnectionSolver(repo.asRepo());
    const generator = new PuzzleGenerator(repo.asRepo(), solver);

    const puzzle = await generator.generate({ maxMoves: 5, minDepth: 3 });

    expect(puzzle).not.toBeNull();
    expect(puzzle!.par).toBeGreaterThanOrEqual(3);
  });

  it("returns null when the graph has no interesting target", async () => {
    const repo = new FakePlayers(
      new Map([
        [1, [edge(2)]],
        [2, [edge(1)]],
      ]),
    );
    const solver = new ConnectionSolver(repo.asRepo());
    const generator = new PuzzleGenerator(repo.asRepo(), solver);

    await expect(generator.generate({ maxMoves: 5 })).resolves.toBeNull();
  });

  it("respects season filters during generation", async () => {
    const repo = new FakePlayers(
      new Map([
        [1, [edge(2, 2020), edge(3, 2020)]],
        [2, [edge(1, 2020), edge(4, 2020), edge(3, 2010)]],
        [3, [edge(1, 2020), edge(2, 2010)]],
        [4, [edge(2, 2020)]],
      ]),
    );
    const solver = new ConnectionSolver(repo.asRepo());
    const generator = new PuzzleGenerator(repo.asRepo(), solver);

    const puzzle = await generator.generate({
      maxMoves: 5,
      seasonYearMin: 2015,
      seasonYearMax: 2025,
    });

    expect(puzzle).not.toBeNull();
    expect(puzzle!.par).toBe(2);
  });
});
