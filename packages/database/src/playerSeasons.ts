import type { Pool, PoolClient } from "pg";

type Db = Pool | PoolClient;

export interface PlayerSeasonCsvRow {
  season?: string;
  lg?: string;
  player_id?: string;
  age?: string;
  pos?: string;
  experience?: string;
}

export interface PlayerSeasonInfo {
  brefId: string;
  seasonYear: number;
  age: number | null;
  experience: number | null;
  position: string | null;
}

const parseOptionalInt = (value: string | undefined): number | null => {
  const trimmed = value?.trim() ?? "";
  if (!/^\d+$/.test(trimmed)) return null;
  return Number.parseInt(trimmed, 10);
};

const parseOptionalText = (value: string | undefined): string | null => {
  const trimmed = value?.trim() ?? "";
  if (trimmed === "" || trimmed.toUpperCase() === "NA") return null;
  return trimmed;
};

export function parsePlayerSeasonRow(
  row: PlayerSeasonCsvRow,
): PlayerSeasonInfo | null {
  if (row.lg !== "NBA") return null;
  const brefId = row.player_id?.trim();
  const seasonYear = parseOptionalInt(row.season);
  if (!brefId || seasonYear === null) return null;

  return {
    brefId,
    seasonYear,
    age: parseOptionalInt(row.age),
    experience: parseOptionalInt(row.experience),
    position: parseOptionalText(row.pos),
  };
}

export function collapsePlayerSeasons(
  rows: PlayerSeasonInfo[],
): PlayerSeasonInfo[] {
  const byKey = new Map<string, PlayerSeasonInfo>();
  for (const row of rows) {
    const key = `${row.brefId}:${row.seasonYear}`;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { ...row });
      continue;
    }
    existing.age ??= row.age;
    existing.experience ??= row.experience;
    existing.position ??= row.position;
  }
  return [...byKey.values()];
}

export async function applyPlayerSeasonInfo(
  db: Db,
  rows: PlayerSeasonInfo[],
): Promise<number> {
  const seasons = collapsePlayerSeasons(rows);
  if (seasons.length === 0) return 0;

  const result = await db.query(
    `INSERT INTO player_seasons (player_id, season_year, age, experience, position)
     SELECT p.id, s.season_year, s.age, s.experience, s.position
     FROM unnest($1::text[], $2::int[], $3::smallint[], $4::smallint[], $5::text[])
       AS s(bref_id, season_year, age, experience, position)
     JOIN players p ON p.bref_id = s.bref_id
     ON CONFLICT (player_id, season_year) DO UPDATE
       SET age = EXCLUDED.age,
           experience = EXCLUDED.experience,
           position = EXCLUDED.position`,
    [
      seasons.map((s) => s.brefId),
      seasons.map((s) => s.seasonYear),
      seasons.map((s) => s.age),
      seasons.map((s) => s.experience),
      seasons.map((s) => s.position),
    ],
  );
  return result.rowCount ?? 0;
}
