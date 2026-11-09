import { describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import {
  applyPlayerSeasonInfo,
  collapsePlayerSeasons,
  parsePlayerSeasonRow,
  type PlayerSeasonInfo,
} from "../playerSeasons";

const info = (overrides: Partial<PlayerSeasonInfo> = {}): PlayerSeasonInfo => ({
  brefId: "jamesle01",
  seasonYear: 2024,
  age: 39,
  experience: 21,
  position: "PF",
  ...overrides,
});

describe("parsePlayerSeasonRow", () => {
  it("parses an NBA row", () => {
    expect(
      parsePlayerSeasonRow({
        season: "2024",
        lg: "NBA",
        player_id: "jamesle01",
        age: "39",
        pos: "PF",
        experience: "21",
      }),
    ).toEqual(info());
  });

  it("skips non-NBA rows", () => {
    expect(
      parsePlayerSeasonRow({ season: "1972", lg: "ABA", player_id: "ervinju01" }),
    ).toBeNull();
  });

  it("skips rows without a bref id or season", () => {
    expect(parsePlayerSeasonRow({ season: "2024", lg: "NBA", player_id: "" })).toBeNull();
    expect(parsePlayerSeasonRow({ season: "", lg: "NBA", player_id: "a01" })).toBeNull();
  });

  it("treats NA and blank values as null", () => {
    expect(
      parsePlayerSeasonRow({
        season: "1950",
        lg: "NBA",
        player_id: "armstcu01",
        age: "NA",
        pos: "NA",
        experience: "",
      }),
    ).toEqual({
      brefId: "armstcu01",
      seasonYear: 1950,
      age: null,
      experience: null,
      position: null,
    });
  });
});

describe("collapsePlayerSeasons", () => {
  it("keeps one row per player-season for traded players", () => {
    const rows = collapsePlayerSeasons([
      info({ position: "SF" }),
      info({ position: "PF" }),
      info({ seasonYear: 2025, age: 40, experience: 22 }),
    ]);

    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.seasonYear === 2024)?.position).toBe("SF");
  });

  it("fills missing fields from later rows of the same season", () => {
    const [row] = collapsePlayerSeasons([
      info({ age: null, position: null }),
      info({ age: 39, position: "PF" }),
    ]);

    expect(row).toEqual(info());
  });
});

describe("applyPlayerSeasonInfo", () => {
  it("skips the query when there is nothing to store", async () => {
    const query = vi.fn();
    const stored = await applyPlayerSeasonInfo({ query } as unknown as Pool, []);

    expect(stored).toBe(0);
    expect(query).not.toHaveBeenCalled();
  });

  it("upserts collapsed rows as parallel arrays", async () => {
    const query = vi.fn().mockResolvedValue({ rowCount: 1 });
    const stored = await applyPlayerSeasonInfo({ query } as unknown as Pool, [
      info(),
      info({ position: "SF" }),
    ]);

    expect(stored).toBe(1);
    const [sql, params] = query.mock.calls[0];
    expect(sql).toContain("ON CONFLICT (player_id, season_year) DO UPDATE");
    expect(params).toEqual([["jamesle01"], [2024], [39], [21], ["PF"]]);
  });
});
