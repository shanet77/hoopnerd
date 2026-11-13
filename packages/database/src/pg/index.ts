import type { Pool } from "pg";
import type { Repositories } from "../repository";
import { PgPlayersRepository } from "./players";
import { PgStatsRepository } from "./stats";
import { PgGameStateRepository } from "./gameState";
import { PgSoloRepository } from "./solo";
import { PgDatasetRepository } from "./dataset";

export interface PgRepositories extends Repositories {
  players: PgPlayersRepository;
  dataset: PgDatasetRepository;
}

export const createPgRepositories = (pool: Pool): PgRepositories => ({
  players: new PgPlayersRepository(pool),
  dataset: new PgDatasetRepository(pool),
  stats: new PgStatsRepository(pool),
  gameStates: new PgGameStateRepository(pool),
  solo: new PgSoloRepository(pool),
});
