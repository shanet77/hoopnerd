import { describe, expect, it } from "vitest";
import * as fs from "fs";
import * as path from "path";
import {
  isDateHeader,
  parseTransactionLine,
  resolveTeamAbbreviation,
  TRANSACTIONS_2026_27,
} from "../ingestTransactions";

const datasetsDir = path.resolve(__dirname, "../../../../datasets");
const { getTeamName } = require(path.join(datasetsDir, "team_abbreviation_map.js"));

const NOISE_LINES = new Set(["Logo", "undefined Headshot", "2025", "2026"]);
const POSITIONLESS_WAIVER = /^.+? waived {2}.+\.$/;

const transactionLines = (file: string): string[] =>
  fs
    .readFileSync(path.join(datasetsDir, file), "utf-8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !NOISE_LINES.has(line) && !isDateHeader(line));

describe("2026-27 in-season transactions dataset", () => {
  const lines = transactionLines(TRANSACTIONS_2026_27.file);

  it("targets the 2026-27 season (season_year 2027)", () => {
    expect(TRANSACTIONS_2026_27.seasonYear).toBe(2027);
  });

  it("parses every transaction line", () => {
    const unparsed = lines.filter(
      (line) =>
        !line.includes("draft consideration") &&
        !POSITIONLESS_WAIVER.test(line) &&
        parseTransactionLine(line) === null,
    );
    expect(unparsed).toEqual([]);
  });

  it("only references known NBA teams", () => {
    for (const line of lines) {
      const parsed = parseTransactionLine(line);
      if (!parsed) continue;
      const abbreviation = resolveTeamAbbreviation(parsed.team);
      expect(getTeamName(abbreviation), `${parsed.player} -> ${parsed.team}`).not.toBe(abbreviation);
    }
  });
});
