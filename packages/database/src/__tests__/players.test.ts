import { describe, expect, it } from "vitest";
import { InMemoryPlayersRepository } from "../inMemory/players";
import { InMemorySoloRepository } from "../inMemory/solo";

describe("InMemoryPlayersRepository.getTeammateIds", () => {
  const build = () => {
    const repo = new InMemoryPlayersRepository();
    repo.seedPlayers([
      { id: 1, name: "A", position: "G" },
      { id: 2, name: "B", position: "F" },
      { id: 3, name: "C", position: "C" },
      { id: 4, name: "D", position: "G" },
    ]);
    repo.seedRoster(1, 2, 2020, 10, "Team X");
    repo.seedRoster(1, 3, 2020, 10, "Team X");
    repo.seedRoster(1, 2, 2010, 20, "Team Y");
    repo.seedRoster(1, 4, 2010, 20, "Team Y");
    return repo;
  };

  it("returns distinct teammate ids", async () => {
    const ids = await build().getTeammateIds(1);
    expect(ids.sort()).toEqual([2, 3, 4]);
  });

  it("filters by season range", async () => {
    const repo = build();
    expect((await repo.getTeammateIds(1, 2015, 2025)).sort()).toEqual([2, 3]);
    expect((await repo.getTeammateIds(1, 2005, 2015)).sort()).toEqual([2, 4]);
  });

  it("returns an empty list for an unknown player", async () => {
    await expect(build().getTeammateIds(99)).resolves.toEqual([]);
  });
});

describe("InMemoryPlayersRepository public queries", () => {
  const build = () => {
    const repo = new InMemoryPlayersRepository();
    repo.seedPlayers([
      { id: 1, name: "Bravo", position: "G" },
      { id: 2, name: "Alpha", position: "F" },
      { id: 3, name: "Charlie", position: "C" },
      { id: 4, name: "Delta", position: "G" },
    ]);
    repo.seedTeams([
      { id: 10, abbreviation: "LAL", name: "Lakers", city: "Los Angeles" },
      { id: 20, abbreviation: "BOS", name: "Celtics", city: "Boston" },
    ]);
    repo.seedRoster(1, 2, 2020, 10, "Lakers");
    repo.seedRoster(1, 4, 2020, 20, "Celtics");
    repo.seedRoster(1, 2, 2010, 20, "Celtics");
    repo.seedPlayerSeason(1, 2020, { age: 31, experience: 11, position: "SG" });
    repo.seedPlayerSeason(2, 2020, { age: 24, experience: null, position: "PF" });
    return repo;
  };

  it("keeps every team for a traded player in one season", async () => {
    const detail = await build().getPublicPlayerDetail(1);
    expect(detail).not.toBeNull();
    expect(
      detail!.rosters.map((r) => [r.seasonYear, r.seasonLabel, r.team.name]),
    ).toEqual([
      [2020, "2019-20", "Celtics"],
      [2020, "2019-20", "Lakers"],
      [2010, "2009-10", "Celtics"],
    ]);
  });

  it("attaches per-season attributes to roster entries", async () => {
    const detail = await build().getPublicPlayerDetail(1);
    expect(
      detail!.rosters.map((r) => [r.seasonYear, r.age, r.experience, r.position]),
    ).toEqual([
      [2020, 31, 11, "SG"],
      [2020, 31, 11, "SG"],
      [2010, null, null, null],
    ]);
  });

  it("returns null for an unknown player", async () => {
    await expect(build().getPublicPlayerDetail(99)).resolves.toBeNull();
  });
  it("returns a player with no roster history", async () => {
    const detail = await build().getPublicPlayerDetail(3);
    expect(detail).toEqual({
      id: 3,
      slug: "charlie",
      name: "Charlie",
      position: "C",
      rosters: [],
    });
  });

  it("lists teams ordered by name", async () => {
    const teams = await build().listTeams();
    expect(teams.map((t) => t.abbreviation)).toEqual(["BOS", "LAL"]);
  });

  it("resolves a team abbreviation case-insensitively", async () => {
    const repo = build();
    await expect(repo.getTeamByAbbreviation("lal")).resolves.toEqual({
      id: 10,
      abbreviation: "LAL",
      name: "Lakers",
      city: "Los Angeles",
      slug: "lal",
    });
    await expect(repo.getTeamByAbbreviation("XXX")).resolves.toBeNull();
  });

  it("derives player slugs and resolves them to ids", async () => {
    const repo = build();
    repo.seedPlayers([{ id: 5, name: "Alpha", position: "G" }]);

    const [first, second] = await Promise.all([
      repo.getPublicPlayerDetail(2),
      repo.getPublicPlayerDetail(5),
    ]);
    expect([first?.slug, second?.slug]).toEqual(["alpha", "alpha-2"]);
    await expect(repo.getPlayerIdBySlug("alpha-2")).resolves.toBe(5);
    await expect(repo.getPlayerIdBySlug("nobody")).resolves.toBeNull();
  });

  it("returns a sorted roster for a team and season", async () => {
    const players = await build().getTeamRoster(10, 2020);
    expect(players.map((p) => p.name)).toEqual(["Alpha", "Bravo"]);
  });

  it("includes each roster player's attributes for that season", async () => {
    const players = await build().getTeamRoster(10, 2020);
    expect(players).toEqual([
      {
        id: 2,
        slug: "alpha",
        name: "Alpha",
        position: "F",
        age: 24,
        experience: null,
        seasonPosition: "PF",
      },
      {
        id: 1,
        slug: "bravo",
        name: "Bravo",
        position: "G",
        age: 31,
        experience: 11,
        seasonPosition: "SG",
      },
    ]);
  });

  it("returns null attributes when a roster season has no stored info", async () => {
    const players = await build().getTeamRoster(20, 2010);
    expect(
      players.map((p) => [p.id, p.age, p.experience, p.seasonPosition]),
    ).toEqual([
      [2, null, null, null],
      [1, null, null, null],
    ]);
  });

  it("returns an empty roster for a valid team and unknown season", async () => {
    await expect(build().getTeamRoster(10, 1999)).resolves.toEqual([]);
  });

  it("returns every team's roster for a season, ordered by team name", async () => {
    const rosters = await build().getSeasonRosters(2020);
    expect(
      rosters.map((r) => [r.team.abbreviation, r.players.map((p) => p.name)]),
    ).toEqual([
      ["BOS", ["Bravo", "Delta"]],
      ["LAL", ["Alpha", "Bravo"]],
    ]);
  });

  it("attaches per-season attributes to season roster players", async () => {
    const [, lakers] = await build().getSeasonRosters(2020);
    expect(lakers?.players[0]).toEqual({
      id: 2,
      slug: "alpha",
      name: "Alpha",
      position: "F",
      age: 24,
      experience: null,
      seasonPosition: "PF",
    });
  });

  it("returns no rosters for an unknown season", async () => {
    await expect(build().getSeasonRosters(1999)).resolves.toEqual([]);
  });

  it("lists each player-team-season once for the requested teams", async () => {
    const stints = await build().getTeamStints([20]);
    expect(
      stints
        .map((s) => [s.player.slug, s.teamId, s.seasonYear])
        .sort((a, b) => String(a).localeCompare(String(b))),
    ).toEqual([
      ["alpha", 20, 2010],
      ["bravo", 20, 2010],
      ["bravo", 20, 2020],
      ["delta", 20, 2020],
    ]);
  });

  it("filters team stints by season range", async () => {
    const stints = await build().getTeamStints([10, 20], 2015, 2025);
    expect(stints.every((s) => s.seasonYear === 2020)).toBe(true);
    expect(stints).toHaveLength(4);
  });

  it("returns no team stints for unknown teams", async () => {
    await expect(build().getTeamStints([99])).resolves.toEqual([]);
  });
});

describe("InMemoryPlayersRepository.getPublicTeammates", () => {
  const build = () => {
    const repo = new InMemoryPlayersRepository();
    repo.seedPlayers([
      { id: 1, name: "Bravo", position: "G" },
      { id: 2, name: "Alpha", position: "F" },
      { id: 4, name: "Delta", position: "G" },
    ]);
    repo.seedTeams([
      { id: 10, abbreviation: "LAL", name: "Lakers", city: "Los Angeles" },
      { id: 20, abbreviation: "BOS", name: "Celtics", city: "Boston" },
    ]);
    repo.seedRoster(1, 2, 2020, 10, "Lakers");
    repo.seedRoster(1, 4, 2020, 20, "Celtics");
    repo.seedRoster(1, 2, 2010, 20, "Celtics");
    return repo;
  };

  it("lists teammates with shared stints, most shared first", async () => {
    const result = await build().getPublicTeammates(1);
    expect(result).toEqual({
      player: { id: 1, slug: "bravo", name: "Bravo", position: "G" },
      teammates: [
        {
          player: { id: 2, slug: "alpha", name: "Alpha", position: "F" },
          shared: [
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
          ],
        },
        {
          player: { id: 4, slug: "delta", name: "Delta", position: "G" },
          shared: [
            {
              seasonYear: 2020,
              seasonLabel: "2019-20",
              team: {
                id: 20,
                abbreviation: "BOS",
                name: "Celtics",
                city: "Boston",
                slug: "bos",
              },
            },
          ],
        },
      ],
    });
  });

  it("breaks count ties by name", async () => {
    const repo = build();
    repo.seedRoster(1, 4, 2000, 10, "Lakers");
    const result = await repo.getPublicTeammates(1);
    expect(result!.teammates.map((t) => t.player.id)).toEqual([2, 4]);
  });

  it("filters by season range", async () => {
    const result = await build().getPublicTeammates(1, 2005, 2015);
    expect(result!.teammates).toHaveLength(1);
    expect(result!.teammates[0].player.id).toBe(2);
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

  it("returns null for an unknown player", async () => {
    await expect(build().getPublicTeammates(99)).resolves.toBeNull();
  });
});

describe("InMemorySoloRepository modes", () => {
  const record = (repo: InMemorySoloRepository, streakCount: number) =>
    repo.recordSoloRun({
      userId: "user-1",
      displayName: "Shane",
      streakCount,
      endReason: "forfeit",
      startedAt: new Date(),
      mode: "streak",
    });

  it("keeps puzzle runs out of the streak leaderboard", async () => {
    const repo = new InMemorySoloRepository();
    await record(repo, 4);
    await repo.recordSoloRun({
      userId: "user-2",
      displayName: "Puzzler",
      streakCount: 9,
      endReason: "solved",
      startedAt: new Date(),
      mode: "puzzle",
    });

    const board = await repo.getSoloLeaderboard(7, "UTC", 10);
    expect(board.map((entry) => entry.name)).toEqual(["Shane"]);
  });

  it("does not update personal bests for puzzle runs", async () => {
    const repo = new InMemorySoloRepository();
    await record(repo, 4);
    await repo.recordSoloRun({
      userId: "user-1",
      displayName: "Shane",
      streakCount: 12,
      endReason: "solved",
      startedAt: new Date(),
      mode: "puzzle",
    });

    expect(await repo.getSoloBest("user-1")).toBe(4);
  });
});

describe("InMemoryPlayersRepository.loadRosterSnapshot", () => {
  it("exposes players with slugs, teams and deduplicated stints", async () => {
    const repo = new InMemoryPlayersRepository();
    repo.seedPlayers([
      { id: 1, name: "Alpha", position: "G" },
      { id: 2, name: "Bravo", position: "F" },
    ]);
    repo.seedTeams([
      { id: 10, abbreviation: "LAL", name: "Lakers", city: "Los Angeles" },
    ]);
    repo.seedRoster(1, 2, 2020, 10, "Lakers");
    repo.seedRoster(2, 1, 2020, 10, "Lakers");

    const snapshot = await repo.loadRosterSnapshot();

    expect(snapshot.players).toEqual([
      { id: 1, slug: "alpha", name: "Alpha", position: "G" },
      { id: 2, slug: "bravo", name: "Bravo", position: "F" },
    ]);
    expect(snapshot.teams.map((t) => t.abbreviation)).toEqual(["LAL"]);
    expect(snapshot.stints).toEqual([
      { playerId: 1, teamId: 10, seasonYear: 2020 },
      { playerId: 2, teamId: 10, seasonYear: 2020 },
    ]);
  });
});
