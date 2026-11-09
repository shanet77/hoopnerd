export interface PerGameCsvRow {
  Player?: string;
  Age?: string;
  Team?: string;
  Pos?: string;
  "Player-additional"?: string;
}

export interface PerGameRow {
  brefId: string;
  name: string;
  teamAbbreviation: string;
  age: number | null;
  position: string | null;
}

export interface PerGameDataset {
  file: string;
  seasonYear: number;
}

export const PER_GAME_DATASETS: readonly PerGameDataset[] = [
  { file: "per_game_2027.csv", seasonYear: 2027 },
];

const MULTI_TEAM_TOTAL = /^(\d+TM|TOT)$/;
const BREF_ID = /^[a-z][a-z'.-]*\d{2}$/;

export function parsePerGameRow(row: PerGameCsvRow): PerGameRow | null {
  const brefId = row["Player-additional"]?.trim() ?? "";
  const name = row.Player?.trim() ?? "";
  const teamAbbreviation = row.Team?.trim().toUpperCase() ?? "";
  if (!BREF_ID.test(brefId) || !name || !teamAbbreviation) return null;
  if (MULTI_TEAM_TOTAL.test(teamAbbreviation)) return null;

  const age = row.Age?.trim() ?? "";
  const position = row.Pos?.trim() ?? "";
  return {
    brefId,
    name,
    teamAbbreviation,
    age: /^\d+$/.test(age) ? Number.parseInt(age, 10) : null,
    position: position === "" ? null : position,
  };
}

export function normalizePlayerName(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[.'’]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
