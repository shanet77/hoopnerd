import fs from "fs";
import path from "path";
import type { Pool, PoolClient } from "pg";

// ---------------------------------------------------------------------------
// Top-scorers CSV helpers (moved from @repo/types)
// ---------------------------------------------------------------------------
const MONOREPO_TOP_SCORERS_PATH = path.resolve(
  __dirname,
  "../../..",
  "datasets/top_scorers.csv",
);
export const DEFAULT_TOP_SCORERS_LIMIT = 80;
let topScorerNamesCache: string[] | null = null;

const resolveTopScorersPaths = (): string[] => {
  const candidates: string[] = [];
  const configured = process.env.TOP_SCORERS_CSV_PATH?.trim();
  if (configured) candidates.push(configured);
  candidates.push(MONOREPO_TOP_SCORERS_PATH);
  candidates.push("/app/datasets/top_scorers.csv");
  candidates.push(path.resolve(process.cwd(), "datasets/top_scorers.csv"));
  return [...new Set(candidates)];
};

const parseTopScorerNames = (csv: string, limit: number): string[] => {
  const lines = csv
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const names: string[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    if (line.toLowerCase().startsWith("rank,")) continue;
    const parts = line.split(",");
    if (parts.length < 2) continue;
    const name = parts[1].trim();
    if (!name || seen.has(name)) continue;
    names.push(name);
    seen.add(name);
    if (names.length >= limit) break;
  }
  return names;
};

export const loadTopScorerNames = async (limit: number): Promise<string[]> => {
  if (topScorerNamesCache && topScorerNamesCache.length >= limit) {
    return topScorerNamesCache.slice(0, limit);
  }
  let lastError: unknown = null;
  for (const candidate of resolveTopScorersPaths()) {
    try {
      const csv = await fs.promises.readFile(candidate, "utf8");
      const names = parseTopScorerNames(csv, limit);
      topScorerNamesCache = names;
      return names;
    } catch (error) {
      lastError = error;
    }
  }
  console.error(
    `Failed to load top scorers list (tried ${resolveTopScorersPaths().join(", ")}):`,
    lastError,
  );
  topScorerNamesCache = [];
  return [];
};

/**
 * Stores each top scorer's rank on `players.top_scorer_rank` so the API never
 * reads the CSV at runtime. Names are matched to the namesake with the
 * longest career (top scorers are long-tenured). Idempotent: ranks are
 * rewritten from scratch on each call.
 */
export const applyTopScorerRanks = async (
  db: Pool | PoolClient,
): Promise<number> => {
  const names = await loadTopScorerNames(Number.MAX_SAFE_INTEGER);
  if (names.length === 0) return 0;

  await db.query(
    `UPDATE players SET top_scorer_rank = NULL WHERE top_scorer_rank IS NOT NULL`,
  );
  const result = await db.query(
    `
    UPDATE players p
    SET top_scorer_rank = t.rank
    FROM unnest($1::text[]) WITH ORDINALITY AS t(name, rank)
    WHERE p.id = (
      SELECT p2.id
      FROM players p2
      LEFT JOIN rosters r ON r.player_id = p2.id
      WHERE p2.player_name = t.name
      GROUP BY p2.id
      ORDER BY COUNT(r.player_id) DESC, p2.id
      LIMIT 1
    )
  `,
    [names],
  );
  return result.rowCount ?? 0;
};
