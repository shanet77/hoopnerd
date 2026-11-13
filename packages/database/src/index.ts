import { Pool } from "pg";
import * as path from "path";

// Load env from monorepo root .env. Node built-in (no dotenv dep).
// No-op when the file is absent (e.g. production, where env comes from the
// orchestrator) and never overrides vars already set.
try {
  process.loadEnvFile(path.resolve(__dirname, "../../..", ".env"));
} catch {
  // .env not present — rely on ambient environment
}

const dbName =
  process.env.NODE_ENV === "test"
    ? "connectaball_test"
    : process.env.DB_NAME || "connectaball_dev";

const pool = process.env.DATABASE_URL
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
    })
  : new Pool({
      user: process.env.DB_USER || "postgres",
      host: process.env.DB_HOST || "localhost",
      database: dbName,
      password: process.env.DB_PASSWORD || "postgres",
      port: parseInt(process.env.DB_PORT || "5432"),
    });

export { runMigrations } from "./migrate";
export { createPgRepositories } from "./pg";
export type { PgRepositories } from "./pg";
export { PgDatasetRepository } from "./pg/dataset";
export { InMemoryDatasetRepository } from "./inMemory/dataset";
export { RosterGraph } from "./rosterGraph/RosterGraph";
export type { RosterSnapshot } from "./rosterGraph/RosterGraph";
export { RosterGraphPlayersRepository } from "./rosterGraph/RosterGraphPlayersRepository";
export { createInMemoryRepositories } from "./inMemory";
export { createFranchiseResolver, FRANCHISE_LINEAGES } from "./franchises";
export type { FranchiseLineage } from "./franchises";
export type { InMemoryRepositories } from "./inMemory";
export type {
  Repositories,
  PlayersRepository,
  DatasetRepository,
  DatasetSnapshot,
  GameStateRepository,
  StatsRepository,
  SoloRepository,
  RosterSnapshotSource,
  TeamStint,
  SoloRunRecord,
  SoloRunRecordResult,
  DailyPuzzleRecord,
  DailyResultRecord,
} from "./repository";

export default pool;
