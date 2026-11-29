import { describe, expect, it, vi } from "vitest";
import { findRosterPlayer } from "../players/findRosterPlayer";

const rostered = { id: 7, name: "Tim Duncan", position: "PF", extra: "x" };

const buildPlayers = () => ({
  getPlayerById: vi.fn(async (id: number) => (id === 7 ? rostered : null)),
});

describe("findRosterPlayer", () => {
  it("returns the server record with only id, name and position", async () => {
    const players = buildPlayers();

    const result = await findRosterPlayer(players as any, {
      id: 7,
      name: "Forged",
      position: "C",
    } as any);

    expect(result).toEqual({ id: 7, name: "Tim Duncan", position: "PF" });
  });

  it("returns null when the id is not on the roster", async () => {
    await expect(
      findRosterPlayer(buildPlayers() as any, { id: 8 }),
    ).resolves.toBeNull();
  });

  it.each([undefined, { id: 0 }, { id: -1 }, { id: 1.5 }, { id: "7" }, {}])(
    "rejects malformed submission %j without querying",
    async (submitted) => {
      const players = buildPlayers();

      const result = await findRosterPlayer(players as any, submitted as any);

      expect(result).toBeNull();
      expect(players.getPlayerById).not.toHaveBeenCalled();
    },
  );
});
