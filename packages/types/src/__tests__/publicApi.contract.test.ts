import { describe, expect, it } from "vitest";
import type {
  ApiError,
  ApiResponse,
  PublicPlayer,
  PublicPlayerDetail,
  PublicRosterEntry,
  PublicRosterPlayer,
  PublicSeason,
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

  it("wraps errors in the documented error envelope", () => {
    const error: ApiError = {
      error: { code: "PLAYER_NOT_FOUND", message: "Player not found." },
    };

    expect(error.error.code).toBe("PLAYER_NOT_FOUND");
  });
});
