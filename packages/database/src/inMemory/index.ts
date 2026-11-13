import { InMemoryPlayersRepository } from "./players";
import { InMemoryStatsRepository } from "./stats";
import { InMemoryGameStateRepository } from "./gameState";
import { InMemorySoloRepository } from "./solo";
import { InMemoryDatasetRepository } from "./dataset";

export interface InMemoryRepositories {
  players: InMemoryPlayersRepository;
  dataset: InMemoryDatasetRepository;
  stats: InMemoryStatsRepository;
  gameStates: InMemoryGameStateRepository;
  solo: InMemorySoloRepository;
}

export const createInMemoryRepositories = (): InMemoryRepositories => ({
  players: new InMemoryPlayersRepository(),
  dataset: new InMemoryDatasetRepository(),
  stats: new InMemoryStatsRepository(),
  gameStates: new InMemoryGameStateRepository(),
  solo: new InMemorySoloRepository(),
});
