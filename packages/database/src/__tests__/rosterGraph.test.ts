import { describe, expect, it, vi } from "vitest";
import type { PlayersRepository, RosterSnapshotSource } from "../repository";
import { RosterGraph, type RosterSnapshot } from "../rosterGraph/RosterGraph";
import { RosterGraphPlayersRepository } from "../rosterGraph/RosterGraphPlayersRepository";

// Lakers 2020: 1, 2, 3 · Celtics 2010: 1, 2, 4 · Bulls 1995: 5 alone
const snapshot: RosterSnapshot = {
  players: [
    { id: 1, name: "Alpha", position: "G", slug: "alpha" },
    { id: 2, name: "Charlie", position: "F", slug: "charlie" },
    { id: 3, name: "Bravo", position: "C", slug: "bravo" },
    { id: 4, name: "Delta", position: "G", slug: "delta" },
    { id: 5, name: "Echo", position: "F", slug: "echo" },
  ],
  teams: [
    {
      id: 10,
      abbreviation: "LAL",
      name: "Lakers",
      city: "Los Angeles",
      slug: "lal",
    },
    {
      id: 20,
      abbreviation: "BOS",
      name: "Celtics",
      city: "Boston",
      slug: "bos",
    },
    {
      id: 30,
      abbreviation: "CHI",
      name: "Bulls",
      city: "Chicago",
      slug: "chi",
    },
  ],
  stints: [
    { playerId: 1, teamId: 10, seasonYear: 2020 },
    { playerId: 2, teamId: 10, seasonYear: 2020 },
    { playerId: 3, teamId: 10, seasonYear: 2020 },
    { playerId: 1, teamId: 20, seasonYear: 2010 },
    { playerId: 4, teamId: 20, seasonYear: 2010 },
    { playerId: 2, teamId: 20, seasonYear: 2010 },
    { playerId: 5, teamId: 30, seasonYear: 1995 },
  ],
};

const build = (inner: Partial<PlayersRepository> = {}) => {
  const source: RosterSnapshotSource = {
    loadRosterSnapshot: vi.fn().mockResolvedValue(snapshot),
  };
  const repo = new RosterGraphPlayersRepository(
    inner as PlayersRepository,
    source,
  );
  return { repo, source };
};

describe("RosterGraphPlayersRepository", () => {
  it("validates moves between teammates, honoring season ranges", async () => {
    const { repo } = build();
    expect(await repo.validateMove(1, 2)).toBe(true);
    expect(await repo.validateMove(1, 4)).toBe(true);
    expect(await repo.validateMove(3, 4)).toBe(false);
    expect(await repo.validateMove(1, 4, 2015, 2025)).toBe(false);
    expect(await repo.validateMove(1, 1)).toBe(false);
    expect(await repo.validateMove(1, 99)).toBe(false);
  });

  it("describes the most recent shared stint", async () => {
    const { repo } = build();
    expect(await repo.getConnectionDetails(1, 2)).toEqual({
      fromPlayer: { id: 1, name: "Alpha", position: "G" },
      toPlayer: { id: 2, name: "Charlie", position: "F" },
      seasonYear: 2020,
      teamName: "Lakers",
    });
    expect((await repo.getConnectionDetails(1, 2, 2000, 2015))?.teamName).toBe(
      "Celtics",
    );
    expect(await repo.getConnectionDetails(3, 5)).toBeNull();
  });

  it("lists distinct teammates excluding the player", async () => {
    const { repo } = build();
    expect((await repo.getTeammateIds(1)).sort()).toEqual([2, 3, 4]);
    expect((await repo.getTeammateIds(1, 2005, 2015)).sort()).toEqual([2, 4]);
    expect(await repo.getTeammateIds(5)).toEqual([]);
  });

  it("returns unused candidates sorted by name", async () => {
    const { repo } = build();
    const names = (await repo.getValidCandidates(1, [1, 4])).map((p) => p.name);
    expect(names).toEqual(["Bravo", "Charlie"]);
    expect(await repo.hasAnyValidMove(1, [2, 3, 4])).toBe(false);
    expect(await repo.hasAnyValidMove(1, [2, 3])).toBe(true);
  });

  it("loads the snapshot once and shares it across concurrent calls", async () => {
    const { repo, source } = build();
    await Promise.all([repo.warm(), repo.validateMove(1, 2), repo.getPlayerById(3)]);
    await repo.getTeammateIds(1);
    expect(source.loadRosterSnapshot).toHaveBeenCalledTimes(1);
  });

  it("serves its cached snapshot to other consumers", async () => {
    const { repo, source } = build();
    await repo.warm();
    await expect(repo.loadRosterSnapshot()).resolves.toBe(snapshot);
    expect(source.loadRosterSnapshot).toHaveBeenCalledTimes(1);
  });

  it("retries loading after a failure", async () => {
    const source: RosterSnapshotSource = {
      loadRosterSnapshot: vi
        .fn()
        .mockRejectedValueOnce(new Error("db down"))
        .mockResolvedValue(snapshot),
    };
    const repo = new RosterGraphPlayersRepository({} as PlayersRepository, source);
    await expect(repo.warm()).rejects.toThrow("db down");
    expect(await repo.validateMove(1, 2)).toBe(true);
  });

  it("delegates non-graph queries to the inner repository", async () => {
    const searchPlayers = vi.fn().mockResolvedValue([]);
    const getRandomTopScorer = vi.fn().mockResolvedValue(null);
    const { repo } = build({ searchPlayers, getRandomTopScorer });
    await repo.searchPlayers("al");
    await repo.getRandomTopScorer(80, 1990, 1999);
    expect(searchPlayers).toHaveBeenCalledWith("al");
    expect(getRandomTopScorer).toHaveBeenCalledWith(80, 1990, 1999);
  });

  it("lists public teammates with shared stints from the graph", async () => {
    const { repo } = build();
    const result = await repo.getPublicTeammates(1);
    expect(result!.player).toEqual({
      id: 1,
      slug: "alpha",
      name: "Alpha",
      position: "G",
    });
    expect(result!.teammates.map((t) => t.player.id)).toEqual([2, 3, 4]);
    expect(result!.teammates[0].shared).toEqual([
      {
        seasonYear: 2020,
        seasonLabel: "2019-20",
        team: {
          id: 10,
          abbreviation: "LAL",
          name: "Lakers",
          city: "Los Angeles",
          slug: "lal",
        },
      },
      {
        seasonYear: 2010,
        seasonLabel: "2009-10",
        team: {
          id: 20,
          abbreviation: "BOS",
          name: "Celtics",
          city: "Boston",
          slug: "bos",
        },
      },
    ]);
    expect(result!.teammates[1].player).toEqual({
      id: 3,
      slug: "bravo",
      name: "Bravo",
      position: "C",
    });
    expect(result!.teammates[1].shared).toHaveLength(1);
  });

  it("filters public teammates by season range", async () => {
    const { repo } = build();
    const result = await repo.getPublicTeammates(1, 2005, 2015);
    expect(result!.teammates.map((t) => t.player.id)).toEqual([2, 4]);
    expect(result!.teammates[0].shared).toEqual([
      {
        seasonYear: 2010,
        seasonLabel: "2009-10",
        team: {
          id: 20,
          abbreviation: "BOS",
          name: "Celtics",
          city: "Boston",
          slug: "bos",
        },
      },
    ]);
  });

  it("returns null public teammates for an unknown player", async () => {
    const { repo } = build();
    await expect(repo.getPublicTeammates(99)).resolves.toBeNull();
  });
});

describe("RosterGraph", () => {
  const buildGraph = () => new RosterGraph(snapshot);

  it("returns every shared stint newest-first", () => {
    expect(buildGraph().sharedStints(1, 2)).toEqual([
      { teamId: 10, teamName: "Lakers", seasonYear: 2020 },
      { teamId: 20, teamName: "Celtics", seasonYear: 2010 },
    ]);
    expect(buildGraph().sharedStints(1, 2, { min: 2005, max: 2015 })).toEqual([
      { teamId: 20, teamName: "Celtics", seasonYear: 2010 },
    ]);
    expect(buildGraph().sharedStints(3, 5)).toEqual([]);
  });

  it("findSharedStint keeps returning only the most recent stint", () => {
    expect(buildGraph().findSharedStint(1, 2)).toEqual({
      teamId: 10,
      teamName: "Lakers",
      seasonYear: 2020,
    });
    expect(buildGraph().findSharedStint(1, 2, { min: 2005, max: 2015 })).toEqual({
      teamId: 20,
      teamName: "Celtics",
      seasonYear: 2010,
    });
    expect(buildGraph().findSharedStint(1, 1)).toBeNull();
    expect(buildGraph().findSharedStint(1, 99)).toBeNull();
  });

  it("exposes public player and team shapes", () => {
    expect(buildGraph().getPublicPlayer(1)).toEqual({
      id: 1,
      name: "Alpha",
      position: "G",
      slug: "alpha",
    });
    expect(buildGraph().getPublicTeam(10)).toEqual({
      id: 10,
      abbreviation: "LAL",
      name: "Lakers",
      city: "Los Angeles",
      slug: "lal",
    });
    expect(buildGraph().getPublicPlayer(99)).toBeUndefined();
    expect(buildGraph().getPublicTeam(99)).toBeUndefined();
  });

  it("keeps the gameplay player shape free of public fields", () => {
    expect(buildGraph().getPlayer(1)).toEqual({
      id: 1,
      name: "Alpha",
      position: "G",
    });
  });

  it("maps every teammate to their shared stints in one pass", () => {
    const stintsByTeammate = buildGraph().teammateStints(1);
    expect(stintsByTeammate.get(2)).toEqual([
      { teamId: 10, teamName: "Lakers", seasonYear: 2020 },
      { teamId: 20, teamName: "Celtics", seasonYear: 2010 },
    ]);
    expect(stintsByTeammate.get(3)).toEqual([
      { teamId: 10, teamName: "Lakers", seasonYear: 2020 },
    ]);
    expect(stintsByTeammate.get(4)).toEqual([
      { teamId: 20, teamName: "Celtics", seasonYear: 2010 },
    ]);
    expect(stintsByTeammate.get(1)).toBeUndefined();
    expect(stintsByTeammate.get(5)).toBeUndefined();
    expect(buildGraph().teammateStints(1, { min: 2005, max: 2015 }).has(3)).toBe(
      false,
    );
  });
});
