import { describe, expect, it } from "vitest";
import { createFranchiseResolver, createInMemoryRepositories } from "@repo/database";
import { PublicTeamService } from "../publicTeams/PublicTeamService";

const SEA = { id: 1, abbreviation: "SEA", name: "SuperSonics", city: "Seattle" };
const OKC = { id: 2, abbreviation: "OKC", name: "Thunder", city: "Oklahoma City" };
const BOS = { id: 3, abbreviation: "BOS", name: "Celtics", city: "Boston" };

const buildService = () => {
  const { players } = createInMemoryRepositories();
  players.seedTeams([SEA, OKC, BOS]);
  players.seedPlayers([
    { id: 1, name: "Alpha", position: "G" },
    { id: 2, name: "Bravo", position: "F" },
    { id: 3, name: "Charlie", position: "C" },
  ]);
  const together = (
    a: number,
    b: number,
    seasonYear: number,
    team: typeof SEA,
  ) => {
    players.seedRoster(a, b, seasonYear, team.id, team.name);
    players.seedRoster(b, a, seasonYear, team.id, team.name);
  };
  together(1, 2, 2007, SEA);
  together(1, 2, 2008, SEA);
  together(1, 3, 2009, OKC);
  together(2, 3, 2009, BOS);

  return new PublicTeamService({
    players,
    resolveFranchise: createFranchiseResolver([["SEA", "OKC"]]),
  });
};

describe("PublicTeamService.rosterChanges", () => {
  const names = (players: { name: string }[] | undefined) =>
    players?.map((player) => player.name);

  it("compares a franchise's roster with the previous season", async () => {
    const result = await buildService().rosterChanges("SEA", 2008);

    expect(result?.seasonLabel).toBe("2007-08");
    expect(result?.previousSeasonLabel).toBe("2006-07");
    expect(result?.arrivals).toEqual([]);
    expect(result?.departures).toEqual([]);
    expect(names(result?.retained)).toEqual(["Alpha", "Bravo"]);
  });

  it("follows the franchise across a relocation", async () => {
    const result = await buildService().rosterChanges("OKC", 2009);

    expect(result?.team.abbreviation).toBe("OKC");
    expect(names(result?.retained)).toEqual(["Alpha"]);
    expect(result?.arrivals.map((a) => [a.player.name, a.from])).toEqual([
      ["Charlie", []],
    ]);
    expect(
      result?.departures.map((d) => [
        d.player.name,
        d.to.map((team) => team.abbreviation),
      ]),
    ).toEqual([["Bravo", ["BOS"]]]);
  });

  it("names the teams an arrival played for the season before", async () => {
    const result = await buildService().rosterChanges("BOS", 2009);

    expect(
      result?.arrivals.map((a) => [
        a.player.name,
        a.from.map((team) => team.abbreviation),
      ]),
    ).toEqual([
      ["Bravo", ["SEA"]],
      ["Charlie", []],
    ]);
  });

  it("carries each player's season attributes", async () => {
    const result = await buildService().rosterChanges("OKC", 2009);

    expect(result?.arrivals[0]?.player).toEqual(
      expect.objectContaining({ id: 3, age: null, seasonPosition: null }),
    );
  });

  it("returns empty changes for a season without rosters", async () => {
    const result = await buildService().rosterChanges("OKC", 1990);

    expect(result).toEqual(
      expect.objectContaining({ arrivals: [], departures: [], retained: [] }),
    );
  });

  it("returns null for an unknown team", async () => {
    await expect(buildService().rosterChanges("XXX", 2009)).resolves.toBeNull();
  });
});

describe("PublicTeamService.franchisePlayers", () => {
  it("returns players across every abbreviation of the franchise", async () => {
    const result = await buildService().franchisePlayers("OKC");

    expect(result?.team.abbreviation).toBe("OKC");
    expect(result?.franchiseTeams.map((t) => t.abbreviation)).toEqual([
      "SEA",
      "OKC",
    ]);
    expect(result?.players.map((p) => [p.player.name, p.seasonCount])).toEqual([
      ["Alpha", 3],
      ["Bravo", 2],
      ["Charlie", 1],
    ]);
  });

  it("reports tenure and team-seasons newest first", async () => {
    const result = await buildService().franchisePlayers("SEA");
    const alpha = result?.players[0];

    expect(alpha?.firstSeason).toEqual({ seasonYear: 2007, seasonLabel: "2006-07" });
    expect(alpha?.lastSeason).toEqual({ seasonYear: 2009, seasonLabel: "2008-09" });
    expect(
      alpha?.seasons.map((s) => [s.seasonYear, s.seasonLabel, s.team.abbreviation]),
    ).toEqual([
      [2009, "2008-09", "OKC"],
      [2008, "2007-08", "SEA"],
      [2007, "2006-07", "SEA"],
    ]);
  });

  it("excludes stints with teams outside the franchise", async () => {
    const result = await buildService().franchisePlayers("OKC");
    const bravo = result?.players.find((p) => p.player.name === "Bravo");

    expect(bravo?.seasons.map((s) => s.team.abbreviation)).toEqual(["SEA", "SEA"]);
  });

  it("restricts players to a season range", async () => {
    const result = await buildService().franchisePlayers("OKC", {
      min: 2009,
      max: 2009,
    });

    expect(result?.players.map((p) => p.player.name)).toEqual([
      "Alpha",
      "Charlie",
    ]);
  });

  it("treats a team without a lineage as its own franchise", async () => {
    const result = await buildService().franchisePlayers("bos");

    expect(result?.franchiseTeams.map((t) => t.abbreviation)).toEqual(["BOS"]);
    expect(result?.players.map((p) => p.player.name)).toEqual(["Bravo", "Charlie"]);
  });

  it("returns null for an unknown team", async () => {
    await expect(buildService().franchisePlayers("XXX")).resolves.toBeNull();
  });
});
