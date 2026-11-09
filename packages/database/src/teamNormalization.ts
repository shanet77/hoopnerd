import type { Pool, PoolClient } from "pg";
import { splitTeamName } from "./teamName";
import { TEAM_ALIAS_MERGES, type TeamAliasMerge } from "./teamAbbreviation";

type Db = Pool | PoolClient;
type TeamNameLookup = (abbreviation: string) => string;

export interface TeamNormalizationResult {
  rostersMoved: number;
  teamsRemoved: number;
  teamsRenamed: number;
}

const resolveTeamName = (getTeamName: TeamNameLookup, abbreviation: string) => {
  const fullName = getTeamName(abbreviation);
  if (!fullName || fullName === abbreviation) return null;
  const { city, teamName } = splitTeamName(fullName);
  return { city: city || fullName, teamName: teamName || fullName };
};

export async function upsertTeam(
  db: Db,
  getTeamName: TeamNameLookup,
  abbreviation: string,
): Promise<number> {
  const name = resolveTeamName(getTeamName, abbreviation) ?? {
    city: abbreviation,
    teamName: abbreviation,
  };
  const result = await db.query(
    `INSERT INTO teams (team_name, city, abbreviation)
     VALUES ($1, $2, $3)
     ON CONFLICT (abbreviation) DO UPDATE SET abbreviation = EXCLUDED.abbreviation
     RETURNING id`,
    [name.teamName, name.city, abbreviation],
  );
  return result.rows[0].id;
}

async function mergeTeamAlias(
  db: Db,
  getTeamName: TeamNameLookup,
  merge: TeamAliasMerge,
): Promise<{ rostersMoved: number; teamRemoved: boolean }> {
  const source = await db.query(`SELECT id FROM teams WHERE abbreviation = $1`, [
    merge.from,
  ]);
  const fromId: number | undefined = source.rows[0]?.id;
  if (fromId === undefined) return { rostersMoved: 0, teamRemoved: false };

  const toId = await upsertTeam(db, getTeamName, merge.to);
  const minSeasonYear = merge.minSeasonYear ?? null;

  await db.query(
    `INSERT INTO rosters (player_id, team_id, season_year)
     SELECT player_id, $2, season_year FROM rosters
     WHERE team_id = $1 AND ($3::int IS NULL OR season_year >= $3)
     ON CONFLICT DO NOTHING`,
    [fromId, toId, minSeasonYear],
  );
  const moved = await db.query(
    `DELETE FROM rosters
     WHERE team_id = $1 AND ($2::int IS NULL OR season_year >= $2)`,
    [fromId, minSeasonYear],
  );

  if (minSeasonYear !== null) {
    return { rostersMoved: moved.rowCount ?? 0, teamRemoved: false };
  }

  const removed = await db.query(
    `DELETE FROM teams t
     WHERE t.id = $1 AND NOT EXISTS (SELECT 1 FROM rosters r WHERE r.team_id = t.id)`,
    [fromId],
  );
  return {
    rostersMoved: moved.rowCount ?? 0,
    teamRemoved: (removed.rowCount ?? 0) > 0,
  };
}

async function refreshTeamNames(
  db: Db,
  getTeamName: TeamNameLookup,
): Promise<number> {
  const teams = await db.query(`SELECT abbreviation FROM teams`);
  const abbreviations: string[] = [];
  const names: string[] = [];
  const cities: string[] = [];
  for (const { abbreviation } of teams.rows as { abbreviation: string | null }[]) {
    const trimmed = abbreviation?.trim();
    if (!trimmed) continue;
    const resolved = resolveTeamName(getTeamName, trimmed);
    if (!resolved) continue;
    abbreviations.push(trimmed);
    names.push(resolved.teamName);
    cities.push(resolved.city);
  }
  if (abbreviations.length === 0) return 0;

  const result = await db.query(
    `UPDATE teams t
     SET team_name = s.team_name, city = s.city
     FROM unnest($1::text[], $2::text[], $3::text[]) AS s(abbreviation, team_name, city)
     WHERE t.abbreviation = s.abbreviation
       AND (t.team_name <> s.team_name OR t.city <> s.city)`,
    [abbreviations, names, cities],
  );
  return result.rowCount ?? 0;
}

export async function normalizeTeams(
  db: Db,
  getTeamName: TeamNameLookup,
  merges: readonly TeamAliasMerge[] = TEAM_ALIAS_MERGES,
): Promise<TeamNormalizationResult> {
  let rostersMoved = 0;
  let teamsRemoved = 0;
  for (const merge of merges) {
    const result = await mergeTeamAlias(db, getTeamName, merge);
    rostersMoved += result.rostersMoved;
    if (result.teamRemoved) teamsRemoved += 1;
  }
  const teamsRenamed = await refreshTeamNames(db, getTeamName);
  return { rostersMoved, teamsRemoved, teamsRenamed };
}
