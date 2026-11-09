import type { Pool, PoolClient } from "pg";
import { normalizePlayerName, type PerGameRow } from "./perGameStats";

type Db = Pool | PoolClient;

export interface CandidateStint {
  teamAbbreviation: string;
  seasonYear: number;
}

export interface NameOnlyCandidate {
  id: number;
  name: string;
  stints: CandidateStint[];
}

export interface ReconciliationState {
  playerIdsByBref: Map<string, number>;
  candidates: NameOnlyCandidate[];
}

export interface BrefLink {
  playerId: number;
  brefId: string;
  name: string;
  previousName: string;
}

export interface PlayerMerge {
  fromId: number;
  intoBrefId: string;
  previousName: string;
}

export interface ReconciliationPlan {
  links: BrefLink[];
  merges: PlayerMerge[];
  creates: PerGameRow[];
}

export interface ReconciliationResult {
  linked: number;
  merged: number;
  created: number;
  rostersAdded: number;
}

export type TeamIdResolver = (abbreviation: string) => Promise<number>;

const rankCandidates = (
  candidates: NameOnlyCandidate[],
  teams: Set<string>,
  seasonYear: number,
): NameOnlyCandidate[] => {
  const onTeam = (c: NameOnlyCandidate) =>
    c.stints.some((s) => s.seasonYear === seasonYear && teams.has(s.teamAbbreviation));
  const latest = (c: NameOnlyCandidate) =>
    c.stints.reduce((max, s) => Math.max(max, s.seasonYear), -Infinity);

  return [...candidates].sort(
    (a, b) =>
      Number(onTeam(b)) - Number(onTeam(a)) || latest(b) - latest(a) || a.id - b.id,
  );
};

export function planPerGameReconciliation(
  rows: PerGameRow[],
  seasonYear: number,
  state: ReconciliationState,
): ReconciliationPlan {
  const rowsByBref = new Map<string, PerGameRow[]>();
  for (const row of rows) {
    const list = rowsByBref.get(row.brefId) ?? [];
    list.push(row);
    rowsByBref.set(row.brefId, list);
  }

  const candidatesByName = new Map<string, NameOnlyCandidate[]>();
  for (const candidate of state.candidates) {
    const key = normalizePlayerName(candidate.name);
    const list = candidatesByName.get(key) ?? [];
    list.push(candidate);
    candidatesByName.set(key, list);
  }

  const used = new Set<number>();
  const plan: ReconciliationPlan = { links: [], merges: [], creates: [] };

  for (const [brefId, playerRows] of rowsByBref) {
    const first = playerRows[0];
    const teams = new Set(playerRows.map((r) => r.teamAbbreviation));
    const available = (candidatesByName.get(normalizePlayerName(first.name)) ?? []).filter(
      (c) => !used.has(c.id),
    );
    const [match] = rankCandidates(available, teams, seasonYear);
    const existingId = state.playerIdsByBref.get(brefId);

    if (match) used.add(match.id);

    if (existingId !== undefined) {
      if (match) {
        plan.merges.push({ fromId: match.id, intoBrefId: brefId, previousName: match.name });
      }
      continue;
    }

    if (match) {
      plan.links.push({ playerId: match.id, brefId, name: first.name, previousName: match.name });
      continue;
    }

    plan.creates.push(first);
  }

  return plan;
}

export async function loadReconciliationState(
  db: Db,
  brefIds: string[],
): Promise<ReconciliationState> {
  const existing = await db.query(
    `SELECT id, bref_id FROM players WHERE bref_id = ANY($1::text[])`,
    [brefIds],
  );
  const candidates = await db.query(
    `SELECT p.id, p.player_name AS name,
            COALESCE(
              json_agg(json_build_object(
                'teamAbbreviation', trim(t.abbreviation),
                'seasonYear', r.season_year
              )) FILTER (WHERE r.player_id IS NOT NULL),
              '[]'
            ) AS stints
     FROM players p
     LEFT JOIN rosters r ON r.player_id = p.id
     LEFT JOIN teams t ON t.id = r.team_id
     WHERE p.bref_id IS NULL
     GROUP BY p.id`,
  );

  return {
    playerIdsByBref: new Map(
      existing.rows.map((r: { id: number; bref_id: string }) => [r.bref_id, r.id]),
    ),
    candidates: candidates.rows as NameOnlyCandidate[],
  };
}

const addAlias = async (db: Db, name: string, playerId: number) => {
  await db.query(
    `INSERT INTO player_aliases (name, player_id) VALUES ($1, $2)
     ON CONFLICT (name) DO UPDATE SET player_id = EXCLUDED.player_id`,
    [name, playerId],
  );
};

async function mergePlayer(db: Db, fromId: number, intoId: number): Promise<void> {
  await db.query(
    `INSERT INTO rosters (player_id, team_id, season_year)
     SELECT $2, team_id, season_year FROM rosters WHERE player_id = $1
     ON CONFLICT DO NOTHING`,
    [fromId, intoId],
  );
  await db.query(
    `INSERT INTO player_seasons (player_id, season_year, age, experience, position, source)
     SELECT $2, season_year, age, experience, position, source FROM player_seasons WHERE player_id = $1
     ON CONFLICT DO NOTHING`,
    [fromId, intoId],
  );
  await db.query(
    `UPDATE player_aliases SET player_id = $2 WHERE player_id = $1`,
    [fromId, intoId],
  );
  await db.query(
    `UPDATE daily_puzzles SET start_player_id = $2 WHERE start_player_id = $1`,
    [fromId, intoId],
  );
  await db.query(
    `UPDATE daily_puzzles SET target_player_id = $2 WHERE target_player_id = $1`,
    [fromId, intoId],
  );
  await db.query(`DELETE FROM players WHERE id = $1`, [fromId]);
}

export async function applyPerGameReconciliation(
  db: Db,
  rows: PerGameRow[],
  seasonYear: number,
  plan: ReconciliationPlan,
  playerIdsByBref: Map<string, number>,
  resolveTeamId: TeamIdResolver,
): Promise<ReconciliationResult> {
  const idsByBref = new Map(playerIdsByBref);

  for (const link of plan.links) {
    await db.query(
      `UPDATE players SET bref_id = $2, player_name = $3 WHERE id = $1 AND bref_id IS NULL`,
      [link.playerId, link.brefId, link.name],
    );
    if (link.previousName !== link.name) await addAlias(db, link.previousName, link.playerId);
    idsByBref.set(link.brefId, link.playerId);
  }

  for (const merge of plan.merges) {
    const intoId = idsByBref.get(merge.intoBrefId)!;
    await addAlias(db, merge.previousName, merge.fromId);
    await mergePlayer(db, merge.fromId, intoId);
  }

  for (const row of plan.creates) {
    const inserted = await db.query(
      `INSERT INTO players (bref_id, player_name, position) VALUES ($1, $2, $3)
       ON CONFLICT (bref_id) DO UPDATE SET player_name = EXCLUDED.player_name
       RETURNING id`,
      [row.brefId, row.name, row.position],
    );
    idsByBref.set(row.brefId, inserted.rows[0].id);
  }

  let rostersAdded = 0;
  for (const row of rows) {
    const playerId = idsByBref.get(row.brefId);
    if (playerId === undefined) continue;
    const teamId = await resolveTeamId(row.teamAbbreviation);
    const result = await db.query(
      `INSERT INTO rosters (player_id, team_id, season_year) VALUES ($1, $2, $3)
       ON CONFLICT DO NOTHING`,
      [playerId, teamId, seasonYear],
    );
    rostersAdded += result.rowCount ?? 0;
  }

  return {
    linked: plan.links.length,
    merged: plan.merges.length,
    created: plan.creates.length,
    rostersAdded,
  };
}

export async function reconcilePerGamePlayers(
  db: Db,
  rows: PerGameRow[],
  seasonYear: number,
  resolveTeamId: TeamIdResolver,
): Promise<ReconciliationResult> {
  const brefIds = [...new Set(rows.map((r) => r.brefId))];
  const state = await loadReconciliationState(db, brefIds);
  const plan = planPerGameReconciliation(rows, seasonYear, state);
  return applyPerGameReconciliation(
    db,
    rows,
    seasonYear,
    plan,
    state.playerIdsByBref,
    resolveTeamId,
  );
}
