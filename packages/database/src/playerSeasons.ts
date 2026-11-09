import type { Pool, PoolClient } from "pg";
import type { PerGameRow } from "./perGameStats";

type Db = Pool | PoolClient;

export const SEASON_INFO_SOURCE = "season_info";
export const PER_GAME_SOURCE = "per_game";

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
    `INSERT INTO player_seasons (player_id, season_year, age, experience, position, source)
     SELECT p.id, s.season_year, s.age, s.experience, s.position, $6::varchar
     FROM unnest($1::text[], $2::int[], $3::smallint[], $4::smallint[], $5::text[])
       AS s(bref_id, season_year, age, experience, position)
     JOIN players p ON p.bref_id = s.bref_id
     ON CONFLICT (player_id, season_year) DO UPDATE
       SET age = EXCLUDED.age,
           experience = EXCLUDED.experience,
           position = EXCLUDED.position,
           source = EXCLUDED.source`,
    [
      seasons.map((s) => s.brefId),
      seasons.map((s) => s.seasonYear),
      seasons.map((s) => s.age),
      seasons.map((s) => s.experience),
      seasons.map((s) => s.position),
      SEASON_INFO_SOURCE,
    ],
  );
  return result.rowCount ?? 0;
}

export interface ExperienceHistory {
  lastKnown: { seasonYear: number; experience: number } | null;
  priorRosterSeasons: number[];
}

export function deriveExperience(history: ExperienceHistory): number | null {
  const { lastKnown, priorRosterSeasons } = history;
  if (lastKnown === null) return priorRosterSeasons.length === 0 ? 1 : null;
  const unrecordedLaterSeason = priorRosterSeasons.some(
    (season) => season > lastKnown.seasonYear,
  );
  return unrecordedLaterSeason ? null : lastKnown.experience + 1;
}

export async function loadExperienceHistories(
  db: Db,
  brefIds: string[],
  seasonYear: number,
): Promise<Map<string, ExperienceHistory>> {
  const result = await db.query(
    `SELECT p.bref_id,
            (
              SELECT json_build_object('seasonYear', ps.season_year, 'experience', ps.experience)
              FROM player_seasons ps
              WHERE ps.player_id = p.id
                AND ps.season_year < $2
                AND ps.experience IS NOT NULL
              ORDER BY ps.season_year DESC
              LIMIT 1
            ) AS last_known,
            ARRAY(
              SELECT DISTINCT r.season_year FROM rosters r
              WHERE r.player_id = p.id AND r.season_year < $2
            ) AS prior_roster_seasons
     FROM players p
     WHERE p.bref_id = ANY($1::text[])`,
    [brefIds, seasonYear],
  );
  return new Map(
    result.rows.map(
      (r: {
        bref_id: string;
        last_known: ExperienceHistory["lastKnown"];
        prior_roster_seasons: number[];
      }) => [
        r.bref_id,
        { lastKnown: r.last_known, priorRosterSeasons: r.prior_roster_seasons },
      ],
    ),
  );
}

export function planPerGameSeasonInfo(
  rows: PerGameRow[],
  seasonYear: number,
  histories: Map<string, ExperienceHistory>,
): PlayerSeasonInfo[] {
  const seen = new Set<string>();
  const seasons: PlayerSeasonInfo[] = [];
  for (const row of rows) {
    if (seen.has(row.brefId)) continue;
    seen.add(row.brefId);
    const history = histories.get(row.brefId);
    if (!history) continue;
    seasons.push({
      brefId: row.brefId,
      seasonYear,
      age: row.age,
      experience: deriveExperience(history),
      position: row.position,
    });
  }
  return seasons;
}

export async function applyPerGameSeasonInfo(
  db: Db,
  rows: PerGameRow[],
  seasonYear: number,
): Promise<number> {
  const brefIds = [...new Set(rows.map((r) => r.brefId))];
  if (brefIds.length === 0) return 0;
  const histories = await loadExperienceHistories(db, brefIds, seasonYear);
  const seasons = planPerGameSeasonInfo(rows, seasonYear, histories);
  if (seasons.length === 0) return 0;

  const result = await db.query(
    `INSERT INTO player_seasons (player_id, season_year, age, experience, position, source)
     SELECT p.id, s.season_year, s.age, s.experience, s.position, $6::varchar
     FROM unnest($1::text[], $2::int[], $3::smallint[], $4::smallint[], $5::text[])
       AS s(bref_id, season_year, age, experience, position)
     JOIN players p ON p.bref_id = s.bref_id
     ON CONFLICT (player_id, season_year) DO UPDATE
       SET age = EXCLUDED.age,
           experience = EXCLUDED.experience,
           position = EXCLUDED.position
       WHERE player_seasons.source = $6::varchar`,
    [
      seasons.map((s) => s.brefId),
      seasons.map((s) => s.seasonYear),
      seasons.map((s) => s.age),
      seasons.map((s) => s.experience),
      seasons.map((s) => s.position),
      PER_GAME_SOURCE,
    ],
  );
  return result.rowCount ?? 0;
}
