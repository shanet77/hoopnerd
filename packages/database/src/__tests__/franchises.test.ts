import { describe, expect, it } from "vitest";
import * as fs from "fs";
import * as path from "path";
import { createFranchiseResolver, FRANCHISE_LINEAGES } from "../franchises";

const datasetsDir = path.resolve(__dirname, "../../../../datasets");

const nbaSeasonsByTeam = (): Map<string, Set<number>> => {
  const csv = fs.readFileSync(
    path.join(datasetsDir, "player_season_info.csv"),
    "utf-8",
  );
  const seasons = new Map<string, Set<number>>();
  for (const line of csv.split("\n").slice(1)) {
    const [season, league, , , , team] = line.split(",");
    if (!season || !team || league !== "NBA") continue;
    const years = seasons.get(team) ?? new Set<number>();
    years.add(Number(season));
    seasons.set(team, years);
  }
  return seasons;
};

describe("createFranchiseResolver", () => {
  const resolve = createFranchiseResolver();

  it("resolves a current team to its full lineage, oldest first", () => {
    expect(resolve("OKC")).toEqual(["SEA", "OKC"]);
    expect(resolve("BRK")).toEqual(["NYN", "NJN", "BRK"]);
  });

  it("resolves a former abbreviation to the same lineage", () => {
    expect(resolve("SEA")).toBe(resolve("OKC"));
    expect(resolve("njn")).toBe(resolve("BRK"));
  });

  it("treats a team without a lineage as its own franchise", () => {
    expect(resolve("BOS")).toEqual(["BOS"]);
    expect(resolve(" mia ")).toEqual(["MIA"]);
  });

  it("accepts injected lineages", () => {
    const custom = createFranchiseResolver([["AAA", "BBB"]]);
    expect(custom("bbb")).toEqual(["AAA", "BBB"]);
    expect(custom("OKC")).toEqual(["OKC"]);
  });
});

describe("FRANCHISE_LINEAGES", () => {
  const seasons = nbaSeasonsByTeam();

  it("lists each abbreviation in at most one lineage", () => {
    const all = FRANCHISE_LINEAGES.flat();
    expect(new Set(all).size).toBe(all.length);
  });

  it("only names abbreviations with NBA seasons in the dataset", () => {
    const missing = FRANCHISE_LINEAGES.flat().filter(
      (abbreviation) => !seasons.has(abbreviation),
    );
    expect(missing).toEqual([]);
  });

  it("never has two abbreviations of one franchise active in a season", () => {
    const overlaps: string[] = [];
    for (const lineage of FRANCHISE_LINEAGES) {
      const owner = new Map<number, string>();
      for (const abbreviation of lineage) {
        for (const year of seasons.get(abbreviation) ?? []) {
          const existing = owner.get(year);
          if (existing) overlaps.push(`${year}: ${existing}/${abbreviation}`);
          owner.set(year, abbreviation);
        }
      }
    }
    expect(overlaps).toEqual([]);
  });

  it("orders each lineage by first season", () => {
    for (const lineage of FRANCHISE_LINEAGES) {
      const firstSeasons = lineage.map((abbreviation) =>
        Math.min(...(seasons.get(abbreviation) ?? [])),
      );
      expect(firstSeasons).toEqual([...firstSeasons].sort((a, b) => a - b));
    }
  });
});
