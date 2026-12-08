import { describe, expect, it, vi } from "vitest";
import type { PublicSharedStint, PublicTeammates } from "@repo/types";
import {
  TeammateCheckError,
  createTeammateChecker,
  sharedStintsWith,
} from "./teammateCheck";

const warriors = {
  id: 10,
  abbreviation: "GSW",
  name: "Warriors",
  city: "Golden State",
  slug: "golden-state-warriors",
};

const stints: PublicSharedStint[] = [
  { seasonYear: 2019, seasonLabel: "2018-19", team: warriors },
  { seasonYear: 2018, seasonLabel: "2017-18", team: warriors },
];

const curryTeammates: PublicTeammates = {
  player: { id: 1, slug: "stephen-curry", name: "Stephen Curry", position: "G" },
  teammates: [
    {
      player: { id: 2, slug: "kevin-durant", name: "Kevin Durant", position: "F" },
      shared: stints,
    },
  ],
};

describe("sharedStintsWith", () => {
  it("returns the team-seasons shared with the other player", () => {
    expect(sharedStintsWith(curryTeammates, 2)).toEqual(stints);
  });

  it("returns nothing when the players never shared a roster", () => {
    expect(sharedStintsWith(curryTeammates, 3)).toEqual([]);
  });
});

describe("createTeammateChecker", () => {
  it("reports players who shared a roster with their stints", async () => {
    const getTeammates = vi.fn().mockResolvedValue(curryTeammates);
    const check = createTeammateChecker({ api: { getTeammates } });

    await expect(check(1, 2)).resolves.toEqual({
      playedTogether: true,
      shared: stints,
    });
    expect(getTeammates).toHaveBeenCalledWith("1");
  });

  it("reports players who never shared a roster", async () => {
    const check = createTeammateChecker({
      api: { getTeammates: vi.fn().mockResolvedValue(curryTeammates) },
    });

    await expect(check(1, 3)).resolves.toEqual({
      playedTogether: false,
      shared: [],
    });
  });

  it("rejects when the first player is unknown", async () => {
    const check = createTeammateChecker({
      api: { getTeammates: vi.fn().mockResolvedValue(null) },
    });

    await expect(check(99, 2)).rejects.toBeInstanceOf(TeammateCheckError);
  });
});
