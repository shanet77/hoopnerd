import { describe, expect, it, vi } from "vitest";
import { InMemoryDatasetRepository } from "@repo/database";
import type { DatasetRepository, DatasetSnapshot } from "@repo/database";
import { PublicDatasetService } from "../publicDataset/PublicDatasetService";

const snapshot: DatasetSnapshot = {
  version: "0123456789abcdef",
  updatedAt: new Date("2026-11-01T12:00:00.000Z"),
  firstSeasonYear: 1947,
  lastSeasonYear: 2027,
  counts: { players: 5000, teams: 30, seasons: 81, rosterEntries: 32000 },
};

const buildService = (seed: DatasetSnapshot = snapshot) => {
  const dataset = new InMemoryDatasetRepository();
  dataset.seedSnapshot(seed);
  return new PublicDatasetService({ dataset, buildId: "build1" });
};

describe("PublicDatasetService.meta", () => {
  it("maps the snapshot to the public meta shape", async () => {
    expect(await buildService().meta()).toEqual({
      datasetVersion: "0123456789abcdef",
      updatedAt: "2026-11-01T12:00:00.000Z",
      coverage: {
        firstSeason: { seasonYear: 1947, seasonLabel: "1946-47" },
        lastSeason: { seasonYear: 2027, seasonLabel: "2026-27" },
      },
      counts: { players: 5000, teams: 30, seasons: 81, rosterEntries: 32000 },
    });
  });

  it("reports no coverage or update time for an empty dataset", async () => {
    const meta = await buildService({
      ...snapshot,
      updatedAt: null,
      firstSeasonYear: null,
      lastSeasonYear: null,
    }).meta();

    expect(meta.updatedAt).toBeNull();
    expect(meta.coverage).toBeNull();
  });

  it("loads the snapshot once", async () => {
    const dataset: DatasetRepository = {
      getDatasetSnapshot: vi.fn().mockResolvedValue(snapshot),
    };
    const service = new PublicDatasetService({ dataset, buildId: "build1" });

    await Promise.all([service.meta(), service.meta(), service.etag()]);

    expect(dataset.getDatasetSnapshot).toHaveBeenCalledTimes(1);
  });

  it("retries after a failed load", async () => {
    const dataset: DatasetRepository = {
      getDatasetSnapshot: vi
        .fn()
        .mockRejectedValueOnce(new Error("db down"))
        .mockResolvedValue(snapshot),
    };
    const service = new PublicDatasetService({ dataset, buildId: "build1" });

    await expect(service.meta()).rejects.toThrow("db down");
    await expect(service.meta()).resolves.toMatchObject({
      datasetVersion: "0123456789abcdef",
    });
  });
});

describe("PublicDatasetService.etag", () => {
  it("combines the dataset version and build id into a weak validator", async () => {
    expect(await buildService().etag()).toBe('W/"0123456789abcdef-build1"');
  });
});
