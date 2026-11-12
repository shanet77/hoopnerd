import { describe, expect, it } from "vitest";
import type { Player } from "@repo/types";
import type { PlayersRepository } from "@repo/database";
import { ConnectionSolver } from "../puzzle/ConnectionSolver";

interface Edge {
  id: number;
  season: number;
}

class FakePlayers {
  constructor(
    private readonly edges: Map<number, Edge[]>,
    private readonly players: Map<number, Player> = new Map(),
  ) {}

  async getTeammateIds(
    playerId: number,
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<number[]> {
    return (this.edges.get(playerId) ?? [])
      .filter(
        (edge) =>
          seasonYearMin === undefined ||
          seasonYearMax === undefined ||
          (edge.season >= seasonYearMin && edge.season <= seasonYearMax),
      )
      .map((edge) => edge.id);
  }

  async getPlayerById(id: number): Promise<Player | null> {
    return this.players.get(id) ?? null;
  }

  async getRandomTopScorer(): Promise<Player | null> {
    return null;
  }

  asRepo(): PlayersRepository {
    return this as unknown as PlayersRepository;
  }
}

const edge = (id: number, season = 2020): Edge => ({ id, season });

const buildGraph = (): FakePlayers =>
  new FakePlayers(
    new Map([
      [1, [edge(2), edge(3)]],
      [2, [edge(1), edge(4)]],
      [3, [edge(1), edge(4)]],
      [4, [edge(2), edge(3), edge(5)]],
      [5, [edge(4)]],
      [6, [edge(7)]],
      [7, [edge(6)]],
      [8, []],
    ]),
  );

describe("ConnectionSolver", () => {
  it("computes distances from the start player", async () => {
    const solver = new ConnectionSolver(buildGraph().asRepo());

    expect(await solver.distance(1, 1)).toBe(0);
    expect(await solver.distance(1, 4)).toBe(2);
    expect(await solver.distance(1, 5)).toBe(3);
    expect(await solver.distance(1, 6)).toBeNull();
  });

  it("returns null when the target exceeds maxHops", async () => {
    const solver = new ConnectionSolver(buildGraph().asRepo());

    expect(await solver.distance(1, 5, { maxHops: 2 })).toBeNull();
    expect(await solver.distance(1, 5, { maxHops: 3 })).toBe(3);
  });

  it("reconstructs a valid shortest path", async () => {
    const solver = new ConnectionSolver(buildGraph().asRepo());

    const path = await solver.shortestPath(1, 5);
    expect(path).toEqual([1, 2, 4, 5]);

    expect(await solver.shortestPath(1, 6)).toBeNull();
    expect(await solver.shortestPath(1, 1)).toEqual([1]);
  });

  it("reports truncation when the path search runs out of budget", async () => {
    const solver = new ConnectionSolver(buildGraph().asRepo());

    expect(await solver.findPath(1, 5, { maxExpansions: 1 })).toEqual({
      path: null,
      truncated: true,
    });
    expect(await solver.findPath(1, 5)).toEqual({
      path: [1, 2, 4, 5],
      truncated: false,
    });
    expect(await solver.findPath(1, 6)).toEqual({
      path: null,
      truncated: false,
    });
  });

  it("prefers the lowest neighbor ids regardless of repository order", async () => {
    const graph = new FakePlayers(
      new Map([
        [1, [edge(3), edge(2)]],
        [2, [edge(1), edge(4)]],
        [3, [edge(1), edge(4)]],
        [4, [edge(3), edge(2)]],
      ]),
    );
    const solver = new ConnectionSolver(graph.asRepo());

    expect(await solver.shortestPath(1, 4)).toEqual([1, 2, 4]);
  });

  it("marks exploration as truncated when the expansion budget is hit", async () => {
    const solver = new ConnectionSolver(buildGraph().asRepo());

    const result = await solver.explore(1, { maxExpansions: 1, maxHops: 10 });
    expect(result.truncated).toBe(true);
    expect(result.depths.size).toBeLessThan(5);
  });

  it("applies season filters to expansion", async () => {
    const graph = new FakePlayers(
      new Map([
        [1, [edge(2, 2020), edge(3, 2010)]],
        [2, []],
        [3, []],
      ]),
    );
    const solver = new ConnectionSolver(graph.asRepo());

    expect(
      await solver.distance(1, 2, { seasonYearMin: 2015, seasonYearMax: 2025 }),
    ).toBe(1);
    expect(
      await solver.distance(1, 3, { seasonYearMin: 2015, seasonYearMax: 2025 }),
    ).toBeNull();
  });
});
