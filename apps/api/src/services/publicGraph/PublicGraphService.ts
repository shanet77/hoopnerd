import type { PlayersRepository } from "@repo/database";
import type {
  PublicCommonTeammate,
  PublicCommonTeammates,
  PublicConnectionPath,
  PublicPathStep,
  PublicTeammates,
} from "@repo/types";
import type { ConnectionSolver } from "../puzzle/ConnectionSolver";

export interface PublicSeasonRange {
  min: number;
  max: number;
}

export interface PublicGraphQueries {
  connectionPath(
    fromId: number,
    toId: number,
    range?: PublicSeasonRange,
  ): Promise<PublicConnectionPath | null>;
  commonTeammates(
    playerId: number,
    otherId: number,
    range?: PublicSeasonRange,
  ): Promise<PublicCommonTeammates | null>;
}

type PublicGraphServiceDependencies = {
  players: PlayersRepository;
  solver: Pick<ConnectionSolver, "findPath">;
  maxExpansions?: number;
};

export const PUBLIC_PATH_MAX_EXPANSIONS = 20_000;

export class PublicGraphService implements PublicGraphQueries {
  constructor(private readonly deps: PublicGraphServiceDependencies) {}

  async connectionPath(
    fromId: number,
    toId: number,
    range?: PublicSeasonRange,
  ): Promise<PublicConnectionPath | null> {
    const [fromTeammates, toTeammates] = await Promise.all([
      this.teammatesOf(fromId, range),
      this.teammatesOf(toId, range),
    ]);
    if (!fromTeammates || !toTeammates) return null;

    const from = fromTeammates.player;
    const to = toTeammates.player;
    const { path, truncated } = await this.deps.solver.findPath(fromId, toId, {
      maxHops: Number.POSITIVE_INFINITY,
      maxExpansions: this.deps.maxExpansions ?? PUBLIC_PATH_MAX_EXPANSIONS,
      seasonYearMin: range?.min,
      seasonYearMax: range?.max,
    });
    if (!path) return { from, to, degrees: null, path: null, truncated };

    const links = await Promise.all(
      path
        .slice(0, -1)
        .map((id, index) =>
          index === 0 ? fromTeammates : this.teammatesOf(id, range),
        ),
    );
    const steps: PublicPathStep[] = [{ player: from, sharedWithPrevious: [] }];
    path.slice(1).forEach((id, index) => {
      const link = links[index]?.teammates.find((t) => t.player.id === id);
      if (!link) {
        throw new Error(
          `Connection path link ${path[index]} -> ${id} has no shared stint`,
        );
      }
      steps.push({ player: link.player, sharedWithPrevious: link.shared });
    });

    return { from, to, degrees: path.length - 1, path: steps, truncated };
  }

  async commonTeammates(
    playerId: number,
    otherId: number,
    range?: PublicSeasonRange,
  ): Promise<PublicCommonTeammates | null> {
    const [mine, theirs] = await Promise.all([
      this.teammatesOf(playerId, range),
      this.teammatesOf(otherId, range),
    ]);
    if (!mine || !theirs) return null;

    const sharedWithOther = new Map(
      theirs.teammates.map((t) => [t.player.id, t.shared]),
    );
    const teammates: PublicCommonTeammate[] = [];
    for (const teammate of mine.teammates) {
      if (teammate.player.id === otherId) continue;
      const shared = sharedWithOther.get(teammate.player.id);
      if (!shared) continue;
      teammates.push({
        player: teammate.player,
        sharedWithPlayer: teammate.shared,
        sharedWithOther: shared,
      });
    }
    teammates.sort(compareCommonTeammates);

    return { player: mine.player, other: theirs.player, teammates };
  }

  private teammatesOf(
    playerId: number,
    range?: PublicSeasonRange,
  ): Promise<PublicTeammates | null> {
    return this.deps.players.getPublicTeammates(
      playerId,
      range?.min,
      range?.max,
    );
  }
}

const sharedCount = (teammate: PublicCommonTeammate): number =>
  teammate.sharedWithPlayer.length + teammate.sharedWithOther.length;

const compareCommonTeammates = (
  a: PublicCommonTeammate,
  b: PublicCommonTeammate,
): number =>
  sharedCount(b) - sharedCount(a) ||
  a.player.name.localeCompare(b.player.name) ||
  a.player.id - b.player.id;
