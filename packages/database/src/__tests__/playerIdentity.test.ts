import { describe, expect, it } from "vitest";
import { planPlayerSeed, type SeasonRow } from "../playerIdentity";

const row = (
  brefId: string,
  name: string,
  teamAbbreviation: string,
  seasonYear: number,
  position: string | null = "G",
): SeasonRow => ({ brefId, name, position, teamAbbreviation, seasonYear });

describe("planPlayerSeed", () => {
  it("keeps distinct players that share a name apart", () => {
    const plans = planPlayerSeed([
      row("jonesbo01", "Bobby Jones", "DEN", 1975),
      row("jonesbo01", "Bobby Jones", "PHI", 1980),
      row("jonesbo02", "Bobby Jones", "PHI", 2007),
    ]);

    expect(plans).toHaveLength(2);
    const older = plans.find((p) => p.brefId === "jonesbo01")!;
    const newer = plans.find((p) => p.brefId === "jonesbo02")!;
    expect(older.stints).toHaveLength(2);
    expect(newer.stints).toEqual([{ teamAbbreviation: "PHI", seasonYear: 2007 }]);
  });

  it("lets only the most recently active namesake claim a legacy row", () => {
    const plans = planPlayerSeed([
      row("smithch01", "Charles Smith", "BOS", 1990),
      row("smithch02", "Charles Smith", "SAS", 2000),
      row("unique01", "Unique Name", "LAL", 1995),
    ]);

    const claimers = plans.filter((p) => p.mayClaimLegacyRow).map((p) => p.brefId);
    expect(claimers.sort()).toEqual(["smithch02", "unique01"]);
  });

  it("marks stints shared with a namesake as non-exclusive", () => {
    const plans = planPlayerSeed([
      row("a01", "Same Name", "NYK", 2001),
      row("a01", "Same Name", "BOS", 2002),
      row("a02", "Same Name", "NYK", 2001),
    ]);

    const a01 = plans.find((p) => p.brefId === "a01")!;
    expect(a01.exclusiveStints).toEqual([{ teamAbbreviation: "BOS", seasonYear: 2002 }]);
  });

  it("dedupes repeated stints and takes position from the latest season", () => {
    const [plan] = planPlayerSeed([
      row("x01", "X", "CHI", 1990, "SG"),
      row("x01", "X", "CHI", 1990, "SG"),
      row("x01", "X", "CHI", 1995, "SF"),
    ]);

    expect(plan.stints).toHaveLength(2);
    expect(plan.position).toBe("SF");
  });
});
