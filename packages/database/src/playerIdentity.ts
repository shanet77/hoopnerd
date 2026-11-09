import type { Pool, PoolClient } from "pg";

/**
 * Player identity
 * ---------------
 * A player is identified by their Basketball-Reference id (`bref_id`, e.g.
 * `jonesbo01`), never by display name: dozens of distinct NBA players share a
 * name (Bobby Jones, Charles Smith, ...). Rows created from sources that only
 * carry a name (transaction feeds) have a NULL `bref_id` and are resolved by
 * name, preferring the most recently active namesake.
 */

type Db = Pool | PoolClient;

export interface SeasonRow {
  brefId: string;
  name: string;
  position: string | null;
  teamAbbreviation: string;
  seasonYear: number;
}

export interface Stint {
  teamAbbreviation: string;
  seasonYear: number;
}

export interface PlayerSeedPlan {
  brefId: string;
  name: string;
  /** Position from the player's latest season row. */
  position: string | null;
  stints: Stint[];
  /**
   * Whether this player may take over a legacy row (created before `bref_id`
   * existed) that has the same name. Only one namesake may: the most recently
   * active one, since name-only sources (transactions) refer to current players.
   */
  mayClaimLegacyRow: boolean;
  /**
   * Stints no namesake shares. These are safe to detach from a legacy merged
   * row that belongs to someone else with this name.
   */
  exclusiveStints: Stint[];
}

const stintKey = (s: Stint) => `${s.teamAbbreviation}:${s.seasonYear}`;

export function planPlayerSeed(rows: SeasonRow[]): PlayerSeedPlan[] {
  const byBref = new Map<
    string,
    { name: string; position: string | null; lastSeason: number; stints: Map<string, Stint> }
  >();

  for (const row of rows) {
    let entry = byBref.get(row.brefId);
    if (!entry) {
      entry = { name: row.name, position: row.position, lastSeason: row.seasonYear, stints: new Map() };
      byBref.set(row.brefId, entry);
    }
    if (row.seasonYear >= entry.lastSeason) {
      entry.lastSeason = row.seasonYear;
      entry.position = row.position;
      entry.name = row.name;
    }
    const stint = { teamAbbreviation: row.teamAbbreviation, seasonYear: row.seasonYear };
    entry.stints.set(stintKey(stint), stint);
  }

  const brefsByName = new Map<string, string[]>();
  for (const [brefId, entry] of byBref) {
    const list = brefsByName.get(entry.name) ?? [];
    list.push(brefId);
    brefsByName.set(entry.name, list);
  }

  const plans: PlayerSeedPlan[] = [];
  for (const [name, brefIds] of brefsByName) {
    // Most recently active first; bref id breaks ties deterministically.
    const ordered = [...brefIds].sort(
      (a, b) =>
        byBref.get(b)!.lastSeason - byBref.get(a)!.lastSeason || a.localeCompare(b),
    );

    ordered.forEach((brefId, index) => {
      const entry = byBref.get(brefId)!;
      const namesakeStints = new Set<string>();
      for (const other of ordered) {
        if (other === brefId) continue;
        for (const key of byBref.get(other)!.stints.keys()) namesakeStints.add(key);
      }
      const stints = [...entry.stints.values()];
      plans.push({
        brefId,
        name,
        position: entry.position,
        stints,
        mayClaimLegacyRow: index === 0,
        exclusiveStints: stints.filter((s) => !namesakeStints.has(stintKey(s))),
      });
    });
  }

  return plans;
}

/** Returns the player id for a seed plan, creating or claiming a row as needed. */
export async function upsertSeededPlayer(db: Db, plan: PlayerSeedPlan): Promise<number> {
  const existing = await db.query(
    `UPDATE players SET player_name = $2, position = $3 WHERE bref_id = $1 RETURNING id`,
    [plan.brefId, plan.name, plan.position],
  );
  if (existing.rows[0]) return existing.rows[0].id;

  if (plan.mayClaimLegacyRow) {
    const claimed = await db.query(
      `UPDATE players SET bref_id = $1, position = $3
       WHERE id = (
         SELECT id FROM players
         WHERE player_name = $2 AND bref_id IS NULL
         ORDER BY id LIMIT 1
       )
       RETURNING id`,
      [plan.brefId, plan.name, plan.position],
    );
    if (claimed.rows[0]) return claimed.rows[0].id;
  }

  const inserted = await db.query(
    `INSERT INTO players (bref_id, player_name, position) VALUES ($1, $2, $3) RETURNING id`,
    [plan.brefId, plan.name, plan.position],
  );
  return inserted.rows[0].id;
}

/**
 * Writes a planned player's roster stints. Exclusive stints still attached to
 * a namesake's row (left over from when players were merged by name) are
 * moved to this player.
 */
export async function writeSeededRosters(
  db: Db,
  playerId: number,
  plan: PlayerSeedPlan,
  teamIds: Map<string, number>,
): Promise<void> {
  const toArrays = (stints: Stint[]) => {
    const teams: number[] = [];
    const seasons: number[] = [];
    for (const s of stints) {
      const teamId = teamIds.get(s.teamAbbreviation);
      if (teamId === undefined) continue;
      teams.push(teamId);
      seasons.push(s.seasonYear);
    }
    return [teams, seasons] as const;
  };

  if (plan.exclusiveStints.length > 0) {
    const [teams, seasons] = toArrays(plan.exclusiveStints);
    await db.query(
      `DELETE FROM rosters r
       USING players p, unnest($3::int[], $4::int[]) AS s(team_id, season_year)
       WHERE r.player_id = p.id
         AND p.player_name = $2
         AND p.id <> $1
         AND r.team_id = s.team_id
         AND r.season_year = s.season_year`,
      [playerId, plan.name, teams, seasons],
    );
  }

  const [teams, seasons] = toArrays(plan.stints);
  await db.query(
    `INSERT INTO rosters (player_id, team_id, season_year)
     SELECT $1, team_id, season_year FROM unnest($2::int[], $3::int[]) AS s(team_id, season_year)
     ON CONFLICT DO NOTHING`,
    [playerId, teams, seasons],
  );
}

/**
 * Resolves a name-only reference (transaction feeds) to a player row,
 * preferring the most recently rostered namesake; creates the player if none
 * exists.
 */
export async function resolvePlayerByName(
  db: Db,
  name: string,
  position?: string | null,
): Promise<{ id: number; isNew: boolean }> {
  const aliased = await db.query(
    `SELECT player_id FROM player_aliases WHERE name = $1`,
    [name],
  );
  if (aliased.rows[0]) {
    return { id: aliased.rows[0].player_id, isNew: false };
  }

  const found = await db.query(
    `SELECT p.id
     FROM players p
     LEFT JOIN rosters r ON r.player_id = p.id
     WHERE p.player_name = $1
     GROUP BY p.id
     ORDER BY MAX(r.season_year) DESC NULLS LAST, p.id
     LIMIT 1`,
    [name],
  );
  if (found.rows[0]) {
    const id: number = found.rows[0].id;
    await db.query(
      `UPDATE players SET position = COALESCE($2, position) WHERE id = $1`,
      [id, position ?? null],
    );
    return { id, isNew: false };
  }

  const inserted = await db.query(
    `INSERT INTO players (player_name, position) VALUES ($1, $2) RETURNING id`,
    [name, position ?? null],
  );
  return { id: inserted.rows[0].id, isNew: true };
}
