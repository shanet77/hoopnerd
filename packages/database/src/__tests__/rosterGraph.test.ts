import { describe, expect, it, vi } from "vitest";
import type { PlayersRepository, RosterSnapshotSource } from "../repository";
import type { RosterSnapshot } from "../rosterGraph/RosterGraph";
import { RosterGraphPlayersRepository } from "../rosterGraph/RosterGraphPlayersRepository";

// Lakers 2020: 1, 2, 3 · Celtics 2010: 1, 4 · Bulls 1995: 5 alone
const snapshot: RosterSnapshot = {
  players: [
    { id: 1, name: "Alpha", position: "G" },
    { id: 2, name: "Charlie", position: "F" },
    { id: 3, name: "Bravo", position: "C" },
    { id: 4, name: "Delta", position: "G" },
    { id: 5, name: "Echo", position: "F" },
  ],
  teams: [
    { id: 10, name: "Lakers" },
    { id: 20, name: "Celtics" },
    { id: 30, name: "Bulls" },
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
});
