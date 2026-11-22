import { describe, expect, it, vi } from "vitest";
import { createFranchiseResolver, type RosterSnapshot } from "@repo/database";
import { PublicSearchService } from "../publicSearch/PublicSearchService";
import {
  editDistance,
  normalizeName,
  tokenCost,
} from "../publicSearch/nameMatching";

const player = (id: number, name: string) => ({
  id,
  slug: name.toLowerCase().replace(/[^a-z]+/g, "-"),
  name,
  position: "G",
});

const team = (id: number, abbreviation: string, name: string) => ({
  id,
  abbreviation,
  name,
  city: "",
  slug: abbreviation.toLowerCase(),
});

const snapshot: RosterSnapshot = {
  players: [
    player(1, "Nikola Jokić"),
    player(2, "Luka Dončić"),
    player(3, "Giannis Antetokounmpo"),
    player(4, "Kevin Durant"),
    player(5, "Shaquille O'Neal"),
    player(6, "Karl-Anthony Towns"),
    player(7, "Nikola Vučević"),
    player(8, "Kevin Garnett"),
  ],
  teams: [
    team(10, "DEN", "Nuggets"),
    team(20, "SEA", "SuperSonics"),
    team(21, "OKC", "Thunder"),
    team(30, "MIN", "Timberwolves"),
    team(40, "LAL", "Lakers"),
  ],
  stints: [
    { playerId: 1, teamId: 10, seasonYear: 2026 },
    { playerId: 2, teamId: 40, seasonYear: 2026 },
    { playerId: 3, teamId: 40, seasonYear: 2026 },
    { playerId: 4, teamId: 20, seasonYear: 2008 },
    { playerId: 4, teamId: 21, seasonYear: 2016 },
    { playerId: 5, teamId: 40, seasonYear: 2004 },
    { playerId: 6, teamId: 30, seasonYear: 2020 },
    { playerId: 7, teamId: 30, seasonYear: 2012 },
    { playerId: 8, teamId: 30, seasonYear: 2007 },
  ],
};

const build = () => {
  const source = { loadRosterSnapshot: vi.fn().mockResolvedValue(snapshot) };
  const service = new PublicSearchService({
    source,
    resolveFranchise: createFranchiseResolver([["SEA", "OKC"]]),
  });
  return { service, source };
};

const names = (players: { name: string }[] | null) =>
  players?.map((p) => p.name);

describe("normalizeName", () => {
  it("strips accents, punctuation and case", () => {
    expect(normalizeName("Nikola Jokić").full).toBe("nikola jokic");
    expect(normalizeName("Shaquille O'Neal").tokens).toEqual([
      "shaquille",
      "oneal",
    ]);
    expect(normalizeName("Karl-Anthony Towns").compact).toBe(
      "karlanthonytowns",
    );
    expect(normalizeName("Søren Łukasz").full).toBe("soren lukasz");
  });
});

describe("editDistance", () => {
  it("counts a transposition as one edit", () => {
    expect(editDistance("jokci", "jokic", 2)).toBe(1);
    expect(editDistance("durnat", "durant", 2)).toBe(1);
  });

  it("stops early once the bound is exceeded", () => {
    expect(editDistance("abcdef", "uvwxyz", 1)).toBe(2);
  });
});

describe("tokenCost", () => {
  it("does not fuzz very short tokens", () => {
    expect(tokenCost("tim", "kim")).toBeNull();
  });
});

describe("PublicSearchService.searchPlayers", () => {
  it("matches accented names from plain ASCII", async () => {
    const { service } = build();
    expect(
      names(await service.searchPlayers({ query: "jokic", limit: 20 })),
    ).toEqual(["Nikola Jokić"]);
    expect(
      names(await service.searchPlayers({ query: "doncic", limit: 20 })),
    ).toEqual(["Luka Dončić"]);
  });

  it("tolerates typos", async () => {
    const { service } = build();
    const search = (query: string) =>
      service.searchPlayers({ query, limit: 20 }).then(names);
    expect(await search("jokci")).toEqual(["Nikola Jokić"]);
    expect(await search("giannis antetokounpo")).toEqual([
      "Giannis Antetokounmpo",
    ]);
    expect(await search("kevn durnat")).toEqual(["Kevin Durant"]);
  });

  it("matches partial and concatenated input", async () => {
    const { service } = build();
    const search = (query: string) =>
      service.searchPlayers({ query, limit: 20 }).then(names);
    expect(await search("antetok")).toEqual(["Giannis Antetokounmpo"]);
    expect(await search("oneal")).toEqual(["Shaquille O'Neal"]);
    expect(await search("karlanthony")).toEqual(["Karl-Anthony Towns"]);
  });

  it("ranks closer matches first, then more recent players", async () => {
    const { service } = build();
    expect(
      names(await service.searchPlayers({ query: "nikola", limit: 20 })),
    ).toEqual(["Nikola Jokić", "Nikola Vučević"]);
    expect(
      names(await service.searchPlayers({ query: "kevin du", limit: 20 })),
    ).toEqual(["Kevin Durant"]);
  });

  it("filters by team across franchise relocations", async () => {
    const { service } = build();
    expect(
      names(await service.searchPlayers({ team: "OKC", limit: 20 })),
    ).toEqual(["Kevin Durant"]);
    expect(
      names(
        await service.searchPlayers({ query: "kevin", team: "min", limit: 20 }),
      ),
    ).toEqual(["Kevin Garnett"]);
  });

  it("returns null for an unknown team", async () => {
    const { service } = build();
    await expect(
      service.searchPlayers({ query: "kevin", team: "XYZ", limit: 20 }),
    ).resolves.toBeNull();
  });

  it("filters by season range, requiring team and season on the same stint", async () => {
    const { service } = build();
    expect(
      names(
        await service.searchPlayers({
          team: "MIN",
          seasons: { min: 2010, max: 2020 },
          limit: 20,
        }),
      ),
    ).toEqual(["Karl-Anthony Towns", "Nikola Vučević"]);
    expect(
      names(
        await service.searchPlayers({
          team: "LAL",
          seasons: { min: 2008, max: 2008 },
          limit: 20,
        }),
      ),
    ).toEqual([]);
  });

  it("filters by active status using the latest season in the dataset", async () => {
    const { service } = build();
    expect(
      names(await service.searchPlayers({ active: true, limit: 20 })),
    ).toEqual(["Giannis Antetokounmpo", "Luka Dončić", "Nikola Jokić"]);
    expect(
      names(
        await service.searchPlayers({
          query: "nikola",
          active: false,
          limit: 20,
        }),
      ),
    ).toEqual(["Nikola Vučević"]);
  });

  it("caps results at the limit", async () => {
    const { service } = build();
    const results = await service.searchPlayers({ query: "a", limit: 2 });
    expect(results).toHaveLength(2);
  });

  it("builds the index once and retries after a failed load", async () => {
    const source = {
      loadRosterSnapshot: vi
        .fn()
        .mockRejectedValueOnce(new Error("db down"))
        .mockResolvedValue(snapshot),
    };
    const service = new PublicSearchService({
      source,
      resolveFranchise: createFranchiseResolver(),
    });
    await expect(service.warm()).rejects.toThrow("db down");
    await service.searchPlayers({ query: "jokic", limit: 1 });
    await service.searchPlayers({ query: "luka", limit: 1 });
    expect(source.loadRosterSnapshot).toHaveBeenCalledTimes(2);
  });
});

describe("PublicSearchService.listPlayers", () => {
  it("returns every player ordered by id", async () => {
    const { service } = build();
    const reversed = new PublicSearchService({
      source: {
        loadRosterSnapshot: vi.fn().mockResolvedValue({
          ...snapshot,
          players: [...snapshot.players].reverse(),
        }),
      },
      resolveFranchise: createFranchiseResolver(),
    });

    const fromBuilt = await service.listPlayers();
    const fromReversed = await reversed.listPlayers();

    expect(fromBuilt.map((p) => p.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(fromReversed).toEqual(fromBuilt);
  });

  it("shares the index with search", async () => {
    const { service, source } = build();

    await service.listPlayers();
    await service.searchPlayers({ query: "jokic", limit: 1 });

    expect(source.loadRosterSnapshot).toHaveBeenCalledTimes(1);
  });
});

describe("PublicSearchService.searchWithCareerSpan", () => {
  it("returns the career span without the slug", async () => {
    const { service } = build();
    expect(
      await service.searchWithCareerSpan({ query: "kevin durant", limit: 1 }),
    ).toEqual([
      {
        id: 4,
        name: "Kevin Durant",
        position: "G",
        firstSeasonYear: 2008,
        lastSeasonYear: 2016,
      },
    ]);
  });

  it("only returns players with a stint inside the season window", async () => {
    const { service } = build();
    const results = await service.searchWithCareerSpan({
      query: "kevin",
      seasons: { min: 2005, max: 2010 },
      limit: 20,
    });
    expect(names(results)).toEqual(["Kevin Durant", "Kevin Garnett"]);
  });
});
