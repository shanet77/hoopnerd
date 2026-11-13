import { describe, expect, it } from "vitest";
import type {
  ApiError,
  ApiResponse,
  PublicCommonTeammate,
  PublicCommonTeammates,
  PublicConnectionPath,
  PublicFranchisePlayers,
  PublicPathStep,
  PublicPlayer,
  PublicPlayerDetail,
  PublicRosterChanges,
  PublicRosterEntry,
  PublicRosterPlayer,
  PublicSeason,
  PublicSeasonRosters,
  PublicSharedStint,
  PublicTeam,
  PublicTeammate,
  PublicTeammates,
  PublicTeamRoster,
} from "..";

const buildTeam = (overrides: Partial<PublicTeam> = {}): PublicTeam => ({
  id: overrides.id ?? 14,
  abbreviation: overrides.abbreviation ?? "LAL",
  name: overrides.name ?? "Lakers",
  city: overrides.city ?? "Los Angeles",
  slug: overrides.slug ?? "lal",
});

describe("@repo/types public API contracts", () => {
  it("exposes only public player fields", () => {
    const player: PublicPlayer = {
      id: 123,
      slug: "example-player",
      name: "Example Player",
      position: "SF",
    };

    expect(Object.keys(player).sort()).toEqual([
      "id",
      "name",
      "position",
      "slug",
    ]);
  });

  it("models a team with the documented fields", () => {
    expect(Object.keys(buildTeam()).sort()).toEqual([
      "abbreviation",
      "city",
      "id",
      "name",
      "slug",
    ]);
  });

  it("keeps every roster row for a season", () => {
    const detail: PublicPlayerDetail = {
      id: 123,
      slug: "example-player",
      name: "Example Player",
      position: "SF",
      rosters: [
        {
          seasonYear: 2025,
          seasonLabel: "2024-25",
          team: buildTeam(),
          age: 30,
          experience: 8,
          position: "SF",
        },
        {
          seasonYear: 2025,
          seasonLabel: "2024-25",
          age: 30,
          experience: 8,
          position: "SF",
          team: buildTeam({
            id: 2,
            abbreviation: "BOS",
            name: "Celtics",
            city: "Boston",
            slug: "bos",
          }),
        },
      ],
    };

    expect(detail.rosters).toHaveLength(2);
    expect(detail.rosters.map((entry) => entry.seasonYear)).toEqual([
      2025, 2025,
    ]);
  });

  it("wraps a team roster in the success envelope", () => {
    const roster: PublicTeamRoster = {
      seasonYear: 2025,
      seasonLabel: "2024-25",
      team: buildTeam(),
      players: [
        {
          id: 123,
          slug: "example-player",
          name: "Example Player",
          position: "SF",
          age: 30,
          experience: 8,
          seasonPosition: "SF",
        },
      ],
    };
    const response: ApiResponse<PublicTeamRoster> = { data: roster };

    expect(response.data.team.abbreviation).toBe("LAL");
    expect(response.data.players).toHaveLength(1);
  });

  it("pairs every roster season year with its label", () => {
    const entry: PublicRosterEntry = {
      seasonYear: 2000,
      seasonLabel: "1999-00",
      team: buildTeam(),
      age: null,
      experience: null,
      position: null,
    };

    expect(Object.keys(entry).sort()).toEqual([
      "age",
      "experience",
      "position",
      "seasonLabel",
      "seasonYear",
      "team",
    ]);
  });

  it("extends a roster player with per-season attributes", () => {
    const player: PublicRosterPlayer = {
      id: 123,
      slug: "example-player",
      name: "Example Player",
      position: "SF",
      age: null,
      experience: null,
      seasonPosition: null,
    };

    expect(Object.keys(player).sort()).toEqual([
      "age",
      "experience",
      "id",
      "name",
      "position",
      "seasonPosition",
      "slug",
    ]);
  });

  it("groups a season's rosters by team", () => {
    const rosters: PublicSeasonRosters = {
      seasonYear: 2025,
      seasonLabel: "2024-25",
      teams: [{ team: buildTeam(), players: [] }],
    };

    expect(Object.keys(rosters).sort()).toEqual([
      "seasonLabel",
      "seasonYear",
      "teams",
    ]);
    expect(Object.keys(rosters.teams[0]).sort()).toEqual(["players", "team"]);
  });

  it("models a franchise's players with tenure and team-seasons", () => {
    const seattle = buildTeam({ id: 7, abbreviation: "SEA", slug: "sea" });
    const franchise: PublicFranchisePlayers = {
      team: seattle,
      franchiseTeams: [seattle, buildTeam({ id: 8, abbreviation: "OKC" })],
      players: [
        {
          player: {
            id: 1,
            slug: "example-player",
            name: "Example Player",
            position: "G",
          },
          seasonCount: 2,
          firstSeason: { seasonYear: 2008, seasonLabel: "2007-08" },
          lastSeason: { seasonYear: 2009, seasonLabel: "2008-09" },
          seasons: [
            { seasonYear: 2009, seasonLabel: "2008-09", team: buildTeam() },
            { seasonYear: 2008, seasonLabel: "2007-08", team: seattle },
          ],
        },
      ],
    };

    expect(Object.keys(franchise).sort()).toEqual([
      "franchiseTeams",
      "players",
      "team",
    ]);
    expect(Object.keys(franchise.players[0]).sort()).toEqual([
      "firstSeason",
      "lastSeason",
      "player",
      "seasonCount",
      "seasons",
    ]);
  });

  it("models roster changes against the previous season", () => {
    const rosterPlayer = {
      id: 1,
      slug: "example-player",
      name: "Example Player",
      position: "G",
      age: 25,
      experience: 3,
      seasonPosition: "PG",
    };
    const changes: PublicRosterChanges = {
      team: buildTeam(),
      seasonYear: 2025,
      seasonLabel: "2024-25",
      previousSeasonYear: 2024,
      previousSeasonLabel: "2023-24",
      arrivals: [{ player: rosterPlayer, from: [buildTeam({ id: 2 })] }],
      departures: [{ player: { ...rosterPlayer, id: 2 }, to: [] }],
      retained: [{ ...rosterPlayer, id: 3 }],
    };

    expect(Object.keys(changes).sort()).toEqual([
      "arrivals",
      "departures",
      "previousSeasonLabel",
      "previousSeasonYear",
      "retained",
      "seasonLabel",
      "seasonYear",
      "team",
    ]);
    expect(Object.keys(changes.arrivals[0]).sort()).toEqual(["from", "player"]);
    expect(Object.keys(changes.departures[0]).sort()).toEqual(["player", "to"]);
  });

  it("models a season with its year and label", () => {
    const season: PublicSeason = { seasonYear: 2024, seasonLabel: "2023-24" };

    expect(Object.keys(season).sort()).toEqual(["seasonLabel", "seasonYear"]);
  });

  it("models a shared stint as a season with a team", () => {
    const stint: PublicSharedStint = {
      seasonYear: 2024,
      seasonLabel: "2023-24",
      team: buildTeam(),
    };

    expect(Object.keys(stint).sort()).toEqual([
      "seasonLabel",
      "seasonYear",
      "team",
    ]);
  });

  it("models a teammates response with the player and ordered teammates", () => {
    const teammate: PublicTeammate = {
      player: {
        id: 456,
        slug: "teammate-player",
        name: "Teammate Player",
        position: "C",
      },
      shared: [
        {
          seasonYear: 2024,
          seasonLabel: "2023-24",
          team: buildTeam(),
        },
      ],
    };
    const teammates: PublicTeammates = {
      player: {
        id: 123,
        slug: "example-player",
        name: "Example Player",
        position: "SF",
      },
      teammates: [teammate],
    };

    expect(Object.keys(teammates).sort()).toEqual(["player", "teammates"]);
    expect(Object.keys(teammate).sort()).toEqual(["player", "shared"]);
  });

  it("models a connection path as ordered steps with shared stints", () => {
    const from: PublicPlayer = {
      id: 123,
      slug: "example-player",
      name: "Example Player",
      position: "SF",
    };
    const to: PublicPlayer = {
      id: 456,
      slug: "teammate-player",
      name: "Teammate Player",
      position: "C",
    };
    const step: PublicPathStep = {
      player: to,
      sharedWithPrevious: [
        { seasonYear: 2024, seasonLabel: "2023-24", team: buildTeam() },
      ],
    };
    const connection: PublicConnectionPath = {
      from,
      to,
      degrees: 1,
      path: [{ player: from, sharedWithPrevious: [] }, step],
      truncated: false,
    };

    expect(Object.keys(connection).sort()).toEqual([
      "degrees",
      "from",
      "path",
      "to",
      "truncated",
    ]);
    expect(Object.keys(step).sort()).toEqual(["player", "sharedWithPrevious"]);
  });

  it("models common teammates with stints shared with each player", () => {
    const teammate: PublicCommonTeammate = {
      player: { id: 789, slug: "common", name: "Common", position: "G" },
      sharedWithPlayer: [
        { seasonYear: 2024, seasonLabel: "2023-24", team: buildTeam() },
      ],
      sharedWithOther: [
        { seasonYear: 2020, seasonLabel: "2019-20", team: buildTeam() },
      ],
    };
    const common: PublicCommonTeammates = {
      player: { id: 123, slug: "a", name: "A", position: "SF" },
      other: { id: 456, slug: "b", name: "B", position: "C" },
      teammates: [teammate],
    };

    expect(Object.keys(common).sort()).toEqual([
      "other",
      "player",
      "teammates",
    ]);
    expect(Object.keys(teammate).sort()).toEqual([
      "player",
      "sharedWithOther",
      "sharedWithPlayer",
    ]);
  });

  it("wraps errors in the documented error envelope", () => {
    const error: ApiError = {
      error: { code: "PLAYER_NOT_FOUND", message: "Player not found." },
    };

    expect(error.error.code).toBe("PLAYER_NOT_FOUND");
  });
});
