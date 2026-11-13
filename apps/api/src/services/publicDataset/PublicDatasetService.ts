import type { DatasetRepository, DatasetSnapshot } from "@repo/database";
import { formatSeasonLabel } from "@repo/types";
import type { PublicDatasetMeta } from "@repo/types";

export interface PublicDatasetQueries {
  meta(): Promise<PublicDatasetMeta>;
  etag(): Promise<string>;
}

type PublicDatasetServiceDependencies = {
  dataset: DatasetRepository;
  buildId: string;
};

export class PublicDatasetService implements PublicDatasetQueries {
  private pending: Promise<PublicDatasetMeta> | null = null;

  constructor(private readonly deps: PublicDatasetServiceDependencies) {}

  meta(): Promise<PublicDatasetMeta> {
    this.pending ??= this.deps.dataset
      .getDatasetSnapshot()
      .then(toPublicMeta)
      .catch((error: unknown) => {
        this.pending = null;
        throw error;
      });
    return this.pending;
  }

  async etag(): Promise<string> {
    const { datasetVersion } = await this.meta();
    return `W/"${datasetVersion}-${this.deps.buildId}"`;
  }
}

function toPublicMeta(snapshot: DatasetSnapshot): PublicDatasetMeta {
  const { firstSeasonYear, lastSeasonYear } = snapshot;
  return {
    datasetVersion: snapshot.version,
    updatedAt: snapshot.updatedAt?.toISOString() ?? null,
    coverage:
      firstSeasonYear === null || lastSeasonYear === null
        ? null
        : {
            firstSeason: toSeason(firstSeasonYear),
            lastSeason: toSeason(lastSeasonYear),
          },
    counts: { ...snapshot.counts },
  };
}

function toSeason(seasonYear: number) {
  return { seasonYear, seasonLabel: formatSeasonLabel(seasonYear) };
}
