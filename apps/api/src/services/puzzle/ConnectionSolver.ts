import type { PlayersRepository } from "@repo/database";

export interface ConnectionExploreOptions {
  maxHops?: number;
  maxExpansions?: number;
  seasonYearMin?: number;
  seasonYearMax?: number;
  stopAtId?: number;
}

export interface ConnectionExploreResult {
  depths: Map<number, number>;
  parents: Map<number, number>;
  truncated: boolean;
}

export interface ConnectionPathResult {
  path: number[] | null;
  truncated: boolean;
}

const DEFAULT_MAX_HOPS = 10;
const DEFAULT_MAX_EXPANSIONS = 2000;

export class ConnectionSolver {
  constructor(
    private readonly players: PlayersRepository,
    private readonly defaultMaxExpansions = DEFAULT_MAX_EXPANSIONS,
  ) {}

  async explore(
    startId: number,
    options: ConnectionExploreOptions = {},
  ): Promise<ConnectionExploreResult> {
    const maxHops = options.maxHops ?? DEFAULT_MAX_HOPS;
    const maxExpansions = options.maxExpansions ?? this.defaultMaxExpansions;
    const depths = new Map<number, number>([[startId, 0]]);
    const parents = new Map<number, number>();
    const queue: number[] = [startId];
    let head = 0;
    let expansions = 0;
    let truncated = false;

    while (head < queue.length) {
      const currentId = queue[head++];
      const depth = depths.get(currentId)!;
      if (depth >= maxHops) continue;
      if (expansions >= maxExpansions) {
        truncated = true;
        break;
      }
      expansions++;

      const neighbors = await this.players.getTeammateIds(
        currentId,
        options.seasonYearMin,
        options.seasonYearMax,
      );

      for (const neighborId of [...neighbors].sort((a, b) => a - b)) {
        if (depths.has(neighborId)) continue;
        depths.set(neighborId, depth + 1);
        parents.set(neighborId, currentId);
        queue.push(neighborId);
        if (options.stopAtId === neighborId) {
          return { depths, parents, truncated };
        }
      }
    }

    return { depths, parents, truncated };
  }

  async distance(
    startId: number,
    targetId: number,
    options: ConnectionExploreOptions = {},
  ): Promise<number | null> {
    if (startId === targetId) return 0;
    const { depths } = await this.explore(startId, {
      ...options,
      stopAtId: targetId,
    });
    return depths.get(targetId) ?? null;
  }

  async findPath(
    startId: number,
    targetId: number,
    options: ConnectionExploreOptions = {},
  ): Promise<ConnectionPathResult> {
    if (startId === targetId) return { path: [startId], truncated: false };
    const { depths, parents, truncated } = await this.explore(startId, {
      ...options,
      stopAtId: targetId,
    });
    if (!depths.has(targetId)) return { path: null, truncated };

    const path = [targetId];
    let cursor = targetId;
    while (cursor !== startId) {
      const parent = parents.get(cursor);
      if (parent === undefined) return { path: null, truncated };
      path.push(parent);
      cursor = parent;
    }
    return { path: path.reverse(), truncated: false };
  }

  async shortestPath(
    startId: number,
    targetId: number,
    options: ConnectionExploreOptions = {},
  ): Promise<number[] | null> {
    return (await this.findPath(startId, targetId, options)).path;
  }
}
