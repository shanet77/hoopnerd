import type { FranchiseLineage, PlayersRepository, TeamStint } from "@repo/database";
import { formatSeasonLabel } from "@repo/types";
import type {
  PublicFranchisePlayer,
  PublicFranchisePlayers,
  PublicSeason,
  PublicTeam,
  PublicTeamSeason,
} from "@repo/types";
import type { PublicSeasonRange } from "../publicGraph/PublicGraphService";

export interface PublicTeamQueries {
  franchisePlayers(
    abbreviation: string,
    range?: PublicSeasonRange,
  ): Promise<PublicFranchisePlayers | null>;
}

type PublicTeamServiceDependencies = {
  players: Pick<PlayersRepository, "listTeams" | "getTeamStints">;
  resolveFranchise: (abbreviation: string) => FranchiseLineage;
};

export class PublicTeamService implements PublicTeamQueries {
  constructor(private readonly deps: PublicTeamServiceDependencies) {}

  async franchisePlayers(
    abbreviation: string,
    range?: PublicSeasonRange,
  ): Promise<PublicFranchisePlayers | null> {
    const franchise = await this.findFranchise(abbreviation);
    if (!franchise) return null;

    const teamsById = new Map(franchise.teams.map((team) => [team.id, team]));
    const stints = await this.deps.players.getTeamStints(
      [...teamsById.keys()],
      range?.min,
      range?.max,
    );

    return {
      team: franchise.team,
      franchiseTeams: franchise.teams,
      players: groupByPlayer(stints, teamsById),
    };
  }

  private async findFranchise(
    abbreviation: string,
  ): Promise<{ team: PublicTeam; teams: PublicTeam[] } | null> {
    const byAbbreviation = new Map(
      (await this.deps.players.listTeams()).map((team) => [
        team.abbreviation.toUpperCase(),
        team,
      ]),
    );
    const team = byAbbreviation.get(abbreviation.toUpperCase());
    if (!team) return null;

    const teams = this.deps
      .resolveFranchise(team.abbreviation)
      .map((code) => byAbbreviation.get(code))
      .filter((member): member is PublicTeam => member !== undefined);
    return { team, teams: teams.length > 0 ? teams : [team] };
  }
}

const toSeason = (seasonYear: number): PublicSeason => ({
  seasonYear,
  seasonLabel: formatSeasonLabel(seasonYear),
});

const groupByPlayer = (
  stints: TeamStint[],
  teamsById: Map<number, PublicTeam>,
): PublicFranchisePlayer[] => {
  const byPlayer = new Map<
    number,
    { player: TeamStint["player"]; seasons: PublicTeamSeason[] }
  >();
  for (const stint of stints) {
    const team = teamsById.get(stint.teamId);
    if (!team) continue;
    const entry = byPlayer.get(stint.player.id) ?? {
      player: stint.player,
      seasons: [],
    };
    entry.seasons.push({ ...toSeason(stint.seasonYear), team });
    byPlayer.set(stint.player.id, entry);
  }

  return [...byPlayer.values()]
    .map(({ player, seasons }) => {
      seasons.sort(
        (a, b) => b.seasonYear - a.seasonYear || a.team.id - b.team.id,
      );
      const years = seasons.map((season) => season.seasonYear);
      return {
        player,
        seasonCount: new Set(years).size,
        firstSeason: toSeason(Math.min(...years)),
        lastSeason: toSeason(Math.max(...years)),
        seasons,
      };
    })
    .sort(
      (a, b) =>
        b.seasonCount - a.seasonCount ||
        a.player.name.localeCompare(b.player.name) ||
        a.player.id - b.player.id,
    );
};
