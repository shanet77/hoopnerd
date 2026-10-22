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
