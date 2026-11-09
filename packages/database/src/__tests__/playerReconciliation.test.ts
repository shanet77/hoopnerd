import { describe, expect, it, vi } from "vitest";
import * as fs from "fs";
import * as path from "path";
import type { Pool } from "pg";
import {
  normalizePlayerName,
  parsePerGameRow,
  PER_GAME_DATASETS,
  type PerGameRow,
} from "../perGameStats";
import {
  applyPerGameReconciliation,
  planPerGameReconciliation,
  type NameOnlyCandidate,
} from "../playerReconciliation";

const row = (overrides: Partial<PerGameRow> = {}): PerGameRow => ({
  brefId: "vucevni01",
  name: "Nikola Vučević",
  teamAbbreviation: "BOS",
  age: 36,
  position: "C",
  ...overrides,
});

const candidate = (
  id: number,
  name: string,
  stints: NameOnlyCandidate["stints"] = [],
): NameOnlyCandidate => ({ id, name, stints });

describe("parsePerGameRow", () => {
  it("parses a player row", () => {
    expect(
      parsePerGameRow({
        Player: "Luka Dončić",
        Age: "27",
        Team: "LAL",
        Pos: "PG",
        "Player-additional": "doncilu01",
      }),
    ).toEqual({
      brefId: "doncilu01",
      name: "Luka Dončić",
      teamAbbreviation: "LAL",
      age: 27,
      position: "PG",
    });
  });

  it("skips the league average row and multi-team totals", () => {
    expect(
      parsePerGameRow({ Player: "League Average", "Player-additional": "-9999" }),
    ).toBeNull();
    expect(
      parsePerGameRow({ Player: "A", Team: "2TM", "Player-additional": "aaaaa01" }),
    ).toBeNull();
  });

  it("parses every player row in each per-game dataset", () => {
    for (const dataset of PER_GAME_DATASETS) {
      const csv = fs.readFileSync(
        path.resolve(__dirname, "../../../../datasets", dataset.file),
        "utf-8",
      );
      const lines = csv.trim().split("\n").slice(1);
      const header = csv.split("\n")[0].split(",");
      const parsed = lines
        .map((line) => Object.fromEntries(line.split(",").map((v, i) => [header[i], v])))
        .map(parsePerGameRow)
        .filter(Boolean);

      expect(parsed.length).toBe(lines.length - 1);
    }
  });
});

describe("normalizePlayerName", () => {
  it("ignores accents, case, and punctuation", () => {
    expect(normalizePlayerName("Nikola Vučević")).toBe(normalizePlayerName("Nikola Vucevic"));
    expect(normalizePlayerName("A.J. Green")).toBe(normalizePlayerName("AJ Green"));
    expect(normalizePlayerName("Kristaps Porziņģis")).toBe("kristaps porzingis");
  });
});

describe("planPerGameReconciliation", () => {
  it("merges a name-only duplicate into the existing bref player", () => {
    const plan = planPerGameReconciliation([row()], 2027, {
      playerIdsByBref: new Map([["vucevni01", 10]]),
      candidates: [candidate(99, "Nikola Vucevic")],
    });

    expect(plan.merges).toEqual([
      { fromId: 99, intoBrefId: "vucevni01", previousName: "Nikola Vucevic" },
    ]);
    expect(plan.links).toEqual([]);
    expect(plan.creates).toEqual([]);
  });

  it("links a name-only player that has no bref row yet", () => {
    const plan = planPerGameReconciliation(
      [row({ brefId: "dybanaj01", name: "AJ Dybantsa", teamAbbreviation: "WAS" })],
      2027,
      { playerIdsByBref: new Map(), candidates: [candidate(5, "AJ Dybantsa")] },
    );

    expect(plan.links).toEqual([
      { playerId: 5, brefId: "dybanaj01", name: "AJ Dybantsa", previousName: "AJ Dybantsa" },
    ]);
  });

  it("creates players with no match", () => {
    const newcomer = row({ brefId: "ikegr01", name: "Graham Ike" });
    const plan = planPerGameReconciliation([newcomer], 2027, {
      playerIdsByBref: new Map(),
      candidates: [],
    });

    expect(plan.creates).toEqual([newcomer]);
  });

  it("prefers the namesake rostered on the same team that season", () => {
    const plan = planPerGameReconciliation(
      [row({ brefId: "smithjo01", name: "John Smith", teamAbbreviation: "MIA" })],
      2027,
      {
        playerIdsByBref: new Map(),
        candidates: [
          candidate(1, "John Smith", [{ teamAbbreviation: "LAL", seasonYear: 2027 }]),
          candidate(2, "John Smith", [{ teamAbbreviation: "MIA", seasonYear: 2027 }]),
        ],
      },
    );

    expect(plan.links.map((l) => l.playerId)).toEqual([2]);
  });

  it("uses each candidate at most once", () => {
    const plan = planPerGameReconciliation(
      [
        row({ brefId: "smithjo01", name: "John Smith", teamAbbreviation: "MIA" }),
        row({ brefId: "smithjo02", name: "John Smith", teamAbbreviation: "LAL" }),
      ],
      2027,
      { playerIdsByBref: new Map(), candidates: [candidate(1, "John Smith")] },
    );

    expect(plan.links).toHaveLength(1);
    expect(plan.creates).toHaveLength(1);
  });
});

describe("applyPerGameReconciliation", () => {
  it("records the old name as an alias and rosters every row", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ id: 50 }], rowCount: 1 });
    const db = { query } as unknown as Pool;
    const resolveTeamId = vi.fn().mockResolvedValue(8);

    const result = await applyPerGameReconciliation(
      db,
      [row()],
      2027,
      {
        links: [],
        merges: [{ fromId: 99, intoBrefId: "vucevni01", previousName: "Nikola Vucevic" }],
        creates: [],
      },
      new Map([["vucevni01", 10]]),
      resolveTeamId,
    );

    const calls = query.mock.calls.map(([sql, params]) => [sql.trim().split(/\s+/).slice(0, 3).join(" "), params]);
    expect(calls).toContainEqual(["INSERT INTO player_aliases", ["Nikola Vucevic", 99]]);
    expect(calls).toContainEqual(["DELETE FROM players", [99]]);
    expect(calls).toContainEqual(["INSERT INTO rosters", [10, 8, 2027]]);
    expect(resolveTeamId).toHaveBeenCalledWith("BOS");
    expect(result).toEqual({ linked: 0, merged: 1, created: 0, rostersAdded: 1 });
  });
});
