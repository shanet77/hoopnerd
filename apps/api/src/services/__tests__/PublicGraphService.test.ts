import { describe, expect, it } from "vitest";
import { createInMemoryRepositories } from "@repo/database";
import { ConnectionSolver } from "../puzzle/ConnectionSolver";
import { PublicGraphService } from "../publicGraph/PublicGraphService";

const LAL = { id: 1, abbreviation: "LAL", name: "Lakers", city: "Los Angeles" };
const MIA = { id: 2, abbreviation: "MIA", name: "Heat", city: "Miami" };
const CLE = {
  id: 3,
  abbreviation: "CLE",
  name: "Cavaliers",
  city: "Cleveland",
};
const BOS = { id: 4, abbreviation: "BOS", name: "Celtics", city: "Boston" };

const buildService = (options: { maxExpansions?: number } = {}) => {
  const { players } = createInMemoryRepositories();
  players.seedTeams([LAL, MIA, CLE, BOS]);
  players.seedPlayers([
    { id: 1, name: "Alpha", position: "G" },
    { id: 2, name: "Bravo", position: "F" },
    { id: 3, name: "Charlie", position: "C" },
    { id: 4, name: "Delta", position: "G" },
    { id: 5, name: "Echo", position: "F" },
    { id: 6, name: "Loner", position: "C" },
  ]);
  const together = (
    a: number,
    b: number,
    seasonYear: number,
    team: typeof LAL,
  ) => {
    players.seedRoster(a, b, seasonYear, team.id, team.name);
    players.seedRoster(b, a, seasonYear, team.id, team.name);
  };
  together(1, 2, 2010, MIA);
  together(1, 3, 2012, MIA);
  together(2, 3, 2012, MIA);
  together(2, 4, 2015, CLE);
  together(2, 4, 2016, CLE);
  together(3, 4, 2018, LAL);
  together(4, 5, 2020, BOS);
  together(1, 3, 2021, LAL);

  const service = new PublicGraphService({
    players,
    solver: new ConnectionSolver(players),
    maxExpansions: options.maxExpansions,
  });
  return service;
};

const stint = (seasonYear: number, team: typeof LAL) =>
  expect.objectContaining({
    seasonYear,
    team: expect.objectContaining({ id: team.id }),
  });

describe("PublicGraphService.connectionPath", () => {
  it("returns the shortest path with the stints linking each step", async () => {
    const result = await buildService().connectionPath(1, 5);

    expect(result?.degrees).toBe(3);
    expect(result?.truncated).toBe(false);
    expect(result?.from.id).toBe(1);
    expect(result?.to.id).toBe(5);
    expect(result?.path?.map((step) => step.player.id)).toEqual([1, 2, 4, 5]);
    expect(result?.path?.[0].sharedWithPrevious).toEqual([]);
    expect(result?.path?.[2].sharedWithPrevious).toEqual([
      stint(2016, CLE),
      stint(2015, CLE),
    ]);
    expect(result?.path?.[3].sharedWithPrevious).toEqual([stint(2020, BOS)]);
  });

  it("returns a zero-degree path from a player to themself", async () => {
    const result = await buildService().connectionPath(2, 2);

    expect(result?.degrees).toBe(0);
    expect(result?.path?.map((step) => step.player.id)).toEqual([2]);
  });

  it("returns a null path when the players are not connected", async () => {
    const result = await buildService().connectionPath(1, 6);

    expect(result).toEqual(
      expect.objectContaining({ degrees: null, path: null, truncated: false }),
    );
    expect(result?.to.id).toBe(6);
  });

  it("restricts links to the season range", async () => {
    const result = await buildService().connectionPath(1, 4, {
      min: 2017,
      max: 2025,
    });

    expect(result?.path?.map((step) => step.player.id)).toEqual([1, 3, 4]);
    expect(result?.path?.[1].sharedWithPrevious).toEqual([stint(2021, LAL)]);
  });

  it("flags a truncated search", async () => {
    const result = await buildService({ maxExpansions: 1 }).connectionPath(
      1,
      5,
    );

    expect(result).toEqual(
      expect.objectContaining({ degrees: null, path: null, truncated: true }),
    );
  });

  it("returns null when either player is unknown", async () => {
    const service = buildService();

    expect(await service.connectionPath(99, 1)).toBeNull();
    expect(await service.connectionPath(1, 99)).toBeNull();
  });
});

describe("PublicGraphService.commonTeammates", () => {
  it("returns shared teammates with each player's stints, ties by name", async () => {
    const result = await buildService().commonTeammates(1, 4);

    expect(result?.player.id).toBe(1);
    expect(result?.other.id).toBe(4);
    expect(result?.teammates.map((t) => t.player.id)).toEqual([2, 3]);
    expect(result?.teammates[0].sharedWithPlayer).toEqual([stint(2010, MIA)]);
    expect(result?.teammates[0].sharedWithOther).toEqual([
      stint(2016, CLE),
      stint(2015, CLE),
    ]);
  });

  it("orders by total shared stints before name", async () => {
    const { players } = createInMemoryRepositories();
    players.seedTeams([LAL]);
    players.seedPlayers([
      { id: 1, name: "Alpha", position: "G" },
      { id: 2, name: "Bravo", position: "F" },
      { id: 3, name: "Zulu", position: "C" },
      { id: 4, name: "Yankee", position: "G" },
    ]);
    for (const [a, b, seasonYear] of [
      [1, 3, 2001],
      [1, 3, 2002],
      [2, 3, 2003],
      [1, 4, 2004],
      [2, 4, 2005],
    ]) {
      players.seedRoster(a, b, seasonYear, LAL.id, LAL.name);
      players.seedRoster(b, a, seasonYear, LAL.id, LAL.name);
    }
    const service = new PublicGraphService({
      players,
      solver: new ConnectionSolver(players),
    });

    const result = await service.commonTeammates(1, 2);

    expect(result?.teammates.map((t) => t.player.id)).toEqual([3, 4]);
  });

  it("excludes the two players themselves", async () => {
    const result = await buildService().commonTeammates(1, 3);

    expect(result?.teammates.map((t) => t.player.id)).toEqual([2]);
  });

  it("restricts both sides to the season range", async () => {
    const result = await buildService().commonTeammates(1, 4, {
      min: 2017,
      max: 2025,
    });

    expect(result?.teammates.map((t) => t.player.id)).toEqual([3]);
    expect(result?.teammates[0].sharedWithPlayer).toEqual([stint(2021, LAL)]);
    expect(result?.teammates[0].sharedWithOther).toEqual([stint(2018, LAL)]);
  });

  it("returns null when either player is unknown", async () => {
    const service = buildService();

    expect(await service.commonTeammates(99, 1)).toBeNull();
    expect(await service.commonTeammates(1, 99)).toBeNull();
  });
});
