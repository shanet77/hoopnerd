import type { Player } from "@repo/types";

export interface RosterSnapshot {
  players: Player[];
  teams: { id: number; name: string }[];
  stints: { playerId: number; teamId: number; seasonYear: number }[];
}

export interface SeasonRange {
  min: number;
  max: number;
}

export interface SharedStint {
  teamId: number;
  teamName: string;
  seasonYear: number;
}

interface Stint {
  teamId: number;
  seasonYear: number;
}

/** Season range only applies when both bounds are given (repository convention). */
export const toSeasonRange = (
  min?: number,
  max?: number,
): SeasonRange | undefined =>
  min !== undefined && max !== undefined ? { min, max } : undefined;

const teamSeasonKey = (teamId: number, seasonYear: number) =>
  teamId * 10_000 + seasonYear;

/**
 * Immutable in-memory index of who played with whom.
 *
 * Teammates are derived on demand from two indexes (player → stints and
 * team-season → roster) rather than a precomputed edge list: a player has a
 * handful of stints and a roster ~15 players, so lookups are a few hundred
 * operations while memory stays proportional to the roster table.
 */
export class RosterGraph {
  private readonly players = new Map<number, Player>();
  private readonly teamNames = new Map<number, string>();
  /** Sorted most recent season first. */
  private readonly stintsByPlayer = new Map<number, Stint[]>();
  private readonly rosterByTeamSeason = new Map<number, number[]>();

  constructor(snapshot: RosterSnapshot) {
    for (const player of snapshot.players) {
      this.players.set(player.id, {
        id: player.id,
        name: player.name,
        position: player.position,
      });
    }
    for (const team of snapshot.teams) this.teamNames.set(team.id, team.name);

    for (const { playerId, teamId, seasonYear } of snapshot.stints) {
      const stints = this.stintsByPlayer.get(playerId) ?? [];
      stints.push({ teamId, seasonYear });
      this.stintsByPlayer.set(playerId, stints);

      const key = teamSeasonKey(teamId, seasonYear);
      const roster = this.rosterByTeamSeason.get(key) ?? [];
      roster.push(playerId);
      this.rosterByTeamSeason.set(key, roster);
    }
    for (const stints of this.stintsByPlayer.values()) {
      stints.sort((a, b) => b.seasonYear - a.seasonYear || a.teamId - b.teamId);
    }
  }

  getPlayer(id: number): Player | undefined {
    return this.players.get(id);
  }

  /** The most recent team-season both players were rostered on, if any. */
  findSharedStint(
    playerAId: number,
    playerBId: number,
    range?: SeasonRange,
  ): SharedStint | null {
    if (playerAId === playerBId || !this.players.has(playerBId)) return null;
    for (const stint of this.stintsInRange(playerAId, range)) {
      const roster = this.rosterByTeamSeason.get(
        teamSeasonKey(stint.teamId, stint.seasonYear),
      );
      if (roster?.includes(playerBId)) {
        return {
          teamId: stint.teamId,
          teamName: this.teamNames.get(stint.teamId) ?? "",
          seasonYear: stint.seasonYear,
        };
      }
    }
    return null;
  }

  /** Distinct teammate ids, excluding the player themself. */
  teammateIds(playerId: number, range?: SeasonRange): Set<number> {
    const ids = new Set<number>();
    for (const stint of this.stintsInRange(playerId, range)) {
      const roster = this.rosterByTeamSeason.get(
        teamSeasonKey(stint.teamId, stint.seasonYear),
      );
      for (const id of roster ?? []) {
        if (id !== playerId) ids.add(id);
      }
    }
    return ids;
  }

  private *stintsInRange(playerId: number, range?: SeasonRange) {
    for (const stint of this.stintsByPlayer.get(playerId) ?? []) {
      if (
        range &&
        (stint.seasonYear < range.min || stint.seasonYear > range.max)
      ) {
        continue;
      }
      yield stint;
    }
  }
}
