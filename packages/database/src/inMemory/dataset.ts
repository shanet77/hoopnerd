import type { DatasetRepository, DatasetSnapshot } from "../repository";

export const EMPTY_DATASET_SNAPSHOT: DatasetSnapshot = {
  version: "in-memory",
  updatedAt: null,
  firstSeasonYear: null,
  lastSeasonYear: null,
  counts: { players: 0, teams: 0, seasons: 0, rosterEntries: 0 },
};

export class InMemoryDatasetRepository implements DatasetRepository {
  private snapshot: DatasetSnapshot = EMPTY_DATASET_SNAPSHOT;

  seedSnapshot(snapshot: DatasetSnapshot) {
    this.snapshot = snapshot;
  }

  async getDatasetSnapshot(): Promise<DatasetSnapshot> {
    return this.snapshot;
  }
}
