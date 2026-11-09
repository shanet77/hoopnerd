import { describe, expect, it, vi } from "vitest";
import * as fs from "fs";
import * as path from "path";
import type { Pool } from "pg";
import { toBrefAbbreviation, TEAM_ALIAS_MERGES } from "../teamAbbreviation";
import { normalizeTeams } from "../teamNormalization";

const datasetsDir = path.resolve(__dirname, "../../../../datasets");
const { getTeamName, getTeamAbbreviation } = require(
  path.join(datasetsDir, "team_abbreviation_map.js"),
);

const currentSeasonCodes = (): Set<string> => {
  const csv = fs.readFileSync(path.join(datasetsDir, "player_season_info.csv"), "utf-8");
  const codes = new Set<string>();
  for (const line of csv.split("\n").slice(1)) {
    const [season, lg, , , , team] = line.split(",");
    if (season === "2026" && lg === "NBA") codes.add(team);
  }
  return codes;
};

describe("toBrefAbbreviation", () => {
  it("maps NBA.com codes to Basketball-Reference codes", () => {
    expect(toBrefAbbreviation("BKN")).toBe("BRK");
    expect(toBrefAbbreviation("cha")).toBe("CHO");
    expect(toBrefAbbreviation("PHX")).toBe("PHO");
  });

  it("passes through codes that already match", () => {
    expect(toBrefAbbreviation("LAL")).toBe("LAL");
  });
});

describe("current feed team resolution", () => {
  it("resolves every current-season offseason team to a code used by the season CSV", () => {
    const offseason = JSON.parse(
      fs.readFileSync(path.join(datasetsDir, "transactions_2026-offseason.json"), "utf-8"),
    );
    const codes = currentSeasonCodes();
    const unresolved = [
      ...new Set<string>(offseason.moves.map((m: { team: string }) => m.team)),
    ].filter((team) => !codes.has(toBrefAbbreviation(team)));

    expect(unresolved).toEqual([]);
  });

  it("resolves current full team names to Basketball-Reference codes", () => {
    const resolve = (name: string) => toBrefAbbreviation(getTeamAbbreviation(name));

    expect(resolve("Brooklyn Nets")).toBe("BRK");
    expect(resolve("Charlotte Hornets")).toBe("CHO");
    expect(resolve("Phoenix Suns")).toBe("PHO");
  });
});

describe("team abbreviation map", () => {
  it("names Charlotte by Basketball-Reference era", () => {
    expect(getTeamName("CHA")).toBe("Charlotte Bobcats");
    expect(getTeamName("CHO")).toBe("Charlotte Hornets");
  });

  it("names every NBA team code in the season CSV", () => {
    const csv = fs.readFileSync(path.join(datasetsDir, "player_season_info.csv"), "utf-8");
    const missing = new Set<string>();
    for (const line of csv.split("\n").slice(1)) {
      const [, lg, , , , team] = line.split(",");
      if (lg === "NBA" && team && getTeamName(team) === team) missing.add(team);
    }

    expect([...missing]).toEqual([]);
  });
});

describe("normalizeTeams", () => {
  const fakeDb = (teams: Record<string, number>) => {
    const query = vi.fn(async (sql: string, params: unknown[] = []) => {
      if (sql.startsWith("SELECT id FROM teams")) {
        const id = teams[params[0] as string];
        return { rows: id === undefined ? [] : [{ id }], rowCount: id === undefined ? 0 : 1 };
      }
      if (sql.includes("INSERT INTO teams")) {
        return { rows: [{ id: teams[params[2] as string] ?? 999 }], rowCount: 1 };
      }
      if (sql.startsWith("SELECT abbreviation FROM teams")) {
        return { rows: Object.keys(teams).map((abbreviation) => ({ abbreviation })) };
      }
      if (sql.includes("DELETE FROM rosters")) return { rows: [], rowCount: 2 };
      if (sql.includes("DELETE FROM teams")) return { rows: [], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    });
    return { db: { query } as unknown as Pool, query };
  };

  it("skips merges whose alias team does not exist", async () => {
    const { db, query } = fakeDb({ BRK: 1 });
    const result = await normalizeTeams(db, getTeamName, [{ from: "BKN", to: "BRK" }]);

    expect(result.rostersMoved).toBe(0);
    expect(result.teamsRemoved).toBe(0);
    expect(query.mock.calls.some(([sql]) => sql.includes("DELETE FROM rosters"))).toBe(false);
  });

  it("moves rosters and removes a fully merged alias team", async () => {
    const { db, query } = fakeDb({ BKN: 7, BRK: 1 });
    const result = await normalizeTeams(db, getTeamName, [{ from: "BKN", to: "BRK" }]);

    expect(result).toMatchObject({ rostersMoved: 2, teamsRemoved: 1 });
    const move = query.mock.calls.find(([sql]) => sql.includes("INSERT INTO rosters"));
    expect(move?.[1]).toEqual([7, 1, null]);
  });

  it("keeps the alias team when only later seasons move", async () => {
    const { db, query } = fakeDb({ CHA: 3, CHO: 4 });
    const result = await normalizeTeams(db, getTeamName, [
      { from: "CHA", to: "CHO", minSeasonYear: 2015 },
    ]);

    expect(result.teamsRemoved).toBe(0);
    const move = query.mock.calls.find(([sql]) => sql.includes("INSERT INTO rosters"));
    expect(move?.[1]).toEqual([3, 4, 2015]);
    expect(query.mock.calls.some(([sql]) => sql.includes("DELETE FROM teams"))).toBe(false);
  });

  it("splits only the current Charlotte era into the Hornets", () => {
    expect(TEAM_ALIAS_MERGES).toContainEqual({ from: "CHA", to: "CHO", minSeasonYear: 2015 });
  });
});
