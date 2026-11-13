import type { FranchiseLineage, PlayersRepository, TeamStint } from "@repo/database";
import { formatSeasonLabel } from "@repo/types";
import type {
  PublicFranchisePlayer,
  PublicFranchisePlayers,
  PublicRosterChanges,
  PublicRosterPlayer,
  PublicSeason,
  PublicSeasonTeamRoster,
  PublicTeam,
  PublicTeamSeason,
} from "@repo/types";
import type { PublicSeasonRange } from "../publicGraph/PublicGraphService";

export interface PublicTeamQueries {
  franchisePlayers(
    abbreviation: string,
    range?: PublicSeasonRange,
  ): Promise<PublicFranchisePlayers | null>;
  rosterChanges(
    abbreviation: string,
    seasonYear: number,
  ): Promise<PublicRosterChanges | null>;
}

type PublicTeamServiceDependencies = {
  players: Pick<
    PlayersRepository,
    "listTeams" | "getTeamStints" | "getSeasonRosters"
  >;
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

  async rosterChanges(
    abbreviation: string,
    seasonYear: number,
  ): Promise<PublicRosterChanges | null> {
    const franchise = await this.findFranchise(abbreviation);
    if (!franchise) return null;

    const previousSeasonYear = seasonYear - 1;
    const franchiseIds = new Set(franchise.teams.map((team) => team.id));
    const [current, previous] = await Promise.all([
      this.deps.players.getSeasonRosters(seasonYear),
      this.deps.players.getSeasonRosters(previousSeasonYear),
    ]);
    const now = indexSeason(current, franchiseIds);
    const before = indexSeason(previous, franchiseIds);

    const arrivals = [...now.members.values()]
      .filter((player) => !before.members.has(player.id))
      .sort(compareRosterPlayers)
      .map((player) => ({ player, from: before.elsewhere.get(player.id) ?? [] }));
    const departures = [...before.members.values()]
      .filter((player) => !now.members.has(player.id))
      .sort(compareRosterPlayers)
      .map((player) => ({ player, to: now.elsewhere.get(player.id) ?? [] }));
    const retained = [...now.members.values()]
      .filter((player) => before.members.has(player.id))
      .sort(compareRosterPlayers);

    return {
      team: franchise.team,
      seasonYear,
      seasonLabel: formatSeasonLabel(seasonYear),
      previousSeasonYear,
      previousSeasonLabel: formatSeasonLabel(previousSeasonYear),
      arrivals,
      departures,
      retained,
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

const indexSeason = (
  rosters: PublicSeasonTeamRoster[],
  franchiseIds: Set<number>,
): {
  members: Map<number, PublicRosterPlayer>;
  elsewhere: Map<number, PublicTeam[]>;
} => {
  const members = new Map<number, PublicRosterPlayer>();
  const elsewhere = new Map<number, PublicTeam[]>();
  for (const { team, players } of rosters) {
    const inFranchise = franchiseIds.has(team.id);
    for (const player of players) {
      if (inFranchise) {
        if (!members.has(player.id)) members.set(player.id, player);
        continue;
      }
      elsewhere.set(player.id, [...(elsewhere.get(player.id) ?? []), team]);
    }
  }
  return { members, elsewhere };
};

const compareRosterPlayers = (
  a: PublicRosterPlayer,
  b: PublicRosterPlayer,
): number => a.name.localeCompare(b.name) || a.id - b.id;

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
