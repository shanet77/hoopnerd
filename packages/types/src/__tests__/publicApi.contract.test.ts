import { describe, expect, it } from "vitest";
import type {
  ApiError,
  ApiResponse,
  PublicPlayer,
  PublicPlayerDetail,
  PublicTeam,
  PublicTeamRoster,
} from "..";

const buildTeam = (overrides: Partial<PublicTeam> = {}): PublicTeam => ({
  id: overrides.id ?? 14,
  abbreviation: overrides.abbreviation ?? "LAL",
  name: overrides.name ?? "Lakers",
  city: overrides.city ?? "Los Angeles",
});

describe("@repo/types public API contracts", () => {
  it("exposes only public player fields", () => {
    const player: PublicPlayer = {
      id: 123,
      name: "Example Player",
      position: "SF",
    };

    expect(Object.keys(player).sort()).toEqual(["id", "name", "position"]);
  });

  it("models a team with the documented fields", () => {
    expect(Object.keys(buildTeam()).sort()).toEqual([
      "abbreviation",
      "city",
      "id",
      "name",
    ]);
  });

  it("keeps every roster row for a season", () => {
    const detail: PublicPlayerDetail = {
      id: 123,
      name: "Example Player",
      position: "SF",
      rosters: [
        { seasonYear: 2025, team: buildTeam() },
        {
          seasonYear: 2025,
          team: buildTeam({
            id: 2,
            abbreviation: "BOS",
            name: "Celtics",
            city: "Boston",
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
      team: buildTeam(),
      players: [{ id: 123, name: "Example Player", position: "SF" }],
    };
    const response: ApiResponse<PublicTeamRoster> = { data: roster };

    expect(response.data.team.abbreviation).toBe("LAL");
    expect(response.data.players).toHaveLength(1);
  });

  it("wraps errors in the documented error envelope", () => {
    const error: ApiError = {
      error: { code: "PLAYER_NOT_FOUND", message: "Player not found." },
    };

    expect(error.error.code).toBe("PLAYER_NOT_FOUND");
  });
});
