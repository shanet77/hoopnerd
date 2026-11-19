import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import supertest from "supertest";
import express from "express";
import { createPublicApiRouter, PUBLIC_CACHE_CONTROL } from "../publicApi";
import type { PlayersRepository } from "@repo/database";
import type { PublicGraphQueries } from "../../services/publicGraph/PublicGraphService";
import type { PublicTeamQueries } from "../../services/publicTeams/PublicTeamService";
import type { PublicDatasetQueries } from "../../services/publicDataset/PublicDatasetService";
import type { PublicSearchQueries } from "../../services/publicSearch/PublicSearchService";
import type { PublicDatasetMeta } from "@repo/types";

const lakers = {
  id: 14,
  abbreviation: "LAL",
  name: "Lakers",
  city: "Los Angeles",
  slug: "lal",
};

const samplePlayer = {
  id: 123,
  slug: "example-player",
  name: "Example Player",
  position: "SF",
};

const sampleMeta: PublicDatasetMeta = {
  datasetVersion: "abc123def4567890",
  updatedAt: "2026-11-01T12:00:00.000Z",
  coverage: {
    firstSeason: { seasonYear: 1947, seasonLabel: "1946-47" },
    lastSeason: { seasonYear: 2027, seasonLabel: "2026-27" },
  },
  counts: { players: 5000, teams: 30, seasons: 81, rosterEntries: 32000 },
};

const sampleEtag = 'W/"abc123def4567890-build1"';

const sampleRosterPlayer = {
  ...samplePlayer,
  age: 27,
  experience: 5,
  seasonPosition: "SF",
};

function createTestApp(
  overrides: Partial<PlayersRepository> = {},
  graphOverrides: Partial<PublicGraphQueries> = {},
  teamOverrides: Partial<PublicTeamQueries> = {},
  datasetOverrides: Partial<PublicDatasetQueries> = {},
  searchOverrides: Partial<PublicSearchQueries> = {},
) {
  const players = {
    getPublicPlayerDetail: vi.fn().mockResolvedValue(null),
    getPlayerIdBySlug: vi.fn().mockResolvedValue(null),
    listTeams: vi.fn().mockResolvedValue([]),
    getTeamByAbbreviation: vi.fn().mockResolvedValue(null),
    getTeamRoster: vi.fn().mockResolvedValue([]),
    getSeasons: vi.fn().mockResolvedValue([]),
    getSeasonRosters: vi.fn().mockResolvedValue([]),
    getPublicTeammates: vi.fn().mockResolvedValue(null),
    ...overrides,
  } as unknown as PlayersRepository;
  const graph: PublicGraphQueries = {
    connectionPath: vi.fn().mockResolvedValue(null),
    commonTeammates: vi.fn().mockResolvedValue(null),
    ...graphOverrides,
  };
  const teams: PublicTeamQueries = {
    franchisePlayers: vi.fn().mockResolvedValue(null),
    rosterChanges: vi.fn().mockResolvedValue(null),
    ...teamOverrides,
  };
  const dataset: PublicDatasetQueries = {
    meta: vi.fn().mockResolvedValue(sampleMeta),
    etag: vi.fn().mockResolvedValue(sampleEtag),
    ...datasetOverrides,
  };
  const search: PublicSearchQueries = {
    searchPlayers: vi.fn().mockResolvedValue([]),
    listPlayers: vi.fn().mockResolvedValue([]),
    ...searchOverrides,
  };

  const app = express();
  app.use(express.json());
  app.use(
    "/api/v1",
    createPublicApiRouter({ players, graph, teams, dataset, search }),
  );
  return { app, players, graph, teams, dataset, search };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("GET /api/v1/players", () => {
  it("returns every player with public cache headers", async () => {
    const { app } = createTestApp({}, {}, {}, {}, {
      listPlayers: vi.fn().mockResolvedValue([samplePlayer]),
    });

    const res = await supertest(app).get("/api/v1/players").expect(200);

    expect(res.body).toEqual({ data: [samplePlayer] });
    expect(res.headers["cache-control"]).toBe(PUBLIC_CACHE_CONTROL);
  });

  it("returns 500 when the player list cannot be loaded", async () => {
    const { app } = createTestApp({}, {}, {}, {}, {
      listPlayers: vi.fn().mockRejectedValue(new Error("db down")),
    });

    await supertest(app).get("/api/v1/players").expect(500);
  });
});

describe("GET /api/v1/players/search", () => {
  const searchApp = (searchPlayers = vi.fn().mockResolvedValue([])) =>
    createTestApp({}, {}, {}, {}, { searchPlayers });

  it("returns players with the default limit", async () => {
    const { app, search } = searchApp(vi.fn().mockResolvedValue([samplePlayer]));

    const res = await supertest(app)
      .get("/api/v1/players/search?q=%20jokic%20")
      .expect(200);

    expect(res.body).toEqual({ data: [samplePlayer] });
    expect(search.searchPlayers).toHaveBeenCalledWith({
      query: "jokic",
      team: undefined,
      seasons: undefined,
      active: undefined,
      limit: 20,
    });
  });

  it("passes an explicit limit and filters through", async () => {
    const { app, search } = searchApp();

    await supertest(app)
      .get("/api/v1/players/search?q=example&limit=5&team=den&season=2026&active=true")
      .expect(200);

    expect(search.searchPlayers).toHaveBeenCalledWith({
      query: "example",
      team: "DEN",
      seasons: { min: 2026, max: 2026 },
      active: true,
      limit: 5,
    });
  });

  it("accepts a season range", async () => {
    const { app, search } = searchApp();

    await supertest(app)
      .get("/api/v1/players/search?q=example&seasonMin=1990&seasonMax=1999")
      .expect(200);

    expect(search.searchPlayers).toHaveBeenCalledWith(
      expect.objectContaining({ seasons: { min: 1990, max: 1999 } }),
    );
  });

  it.each([["?team=SAS"], ["?season=2026"], ["?active=false"], ["?q=&seasonMin=2000&seasonMax=2001"]])(
    "allows omitting q when a filter is given (%s)",
    async (queryString) => {
      const { app, search } = searchApp();

      await supertest(app).get(`/api/v1/players/search${queryString}`).expect(200);

      expect(search.searchPlayers).toHaveBeenCalledWith(
        expect.objectContaining({ query: undefined }),
      );
    },
  );

  it.each([[""], ["?q="], ["?q=%20"], ["?q=a&q=b"]])(
    "returns 400 for a missing or empty query without filters (%s)",
    async (queryString) => {
      const { app } = searchApp();
      const res = await supertest(app)
        .get(`/api/v1/players/search${queryString}`)
        .expect(400);

      expect(res.body.error.code).toBe("INVALID_REQUEST");
    },
  );

  it.each([["abc"], ["0"], ["51"], ["-1"]])(
    "returns 400 for a malformed limit (%s)",
    async (limit) => {
      const { app } = searchApp();
      const res = await supertest(app)
        .get(`/api/v1/players/search?q=example&limit=${limit}`)
        .expect(400);

      expect(res.body.error.code).toBe("INVALID_REQUEST");
    },
  );

  it.each([
    ["team=LA"],
    ["team=LAKERS"],
    ["season=26"],
    ["season=2026&seasonMin=2020&seasonMax=2026"],
    ["seasonMin=2020"],
    ["seasonMin=2026&seasonMax=2020"],
    ["active=yes"],
    ["active=1"],
  ])("returns 400 for an invalid filter (%s)", async (filter) => {
    const { app, search } = searchApp();
    const res = await supertest(app)
      .get(`/api/v1/players/search?q=example&${filter}`)
      .expect(400);

    expect(res.body.error.code).toBe("INVALID_REQUEST");
    expect(search.searchPlayers).not.toHaveBeenCalled();
  });

  it("returns 404 when the team filter matches no team", async () => {
    const { app } = searchApp(vi.fn().mockResolvedValue(null));

    const res = await supertest(app)
      .get("/api/v1/players/search?q=example&team=XYZ")
      .expect(404);

    expect(res.body.error.code).toBe("TEAM_NOT_FOUND");
  });

  it("returns 500 with the error envelope when the query fails", async () => {
    const { app } = searchApp(vi.fn().mockRejectedValue(new Error("boom")));

    const res = await supertest(app)
      .get("/api/v1/players/search?q=example")
      .expect(500);

    expect(res.body).toEqual({
      error: { code: "INTERNAL_ERROR", message: "Internal server error." },
    });
  });
});

describe("GET /api/v1/players/:idOrSlug", () => {
  it("returns player details with roster history", async () => {
    const detail = {
      ...samplePlayer,
      rosters: [
        {
          seasonYear: 2025,
          seasonLabel: "2024-25",
          team: lakers,
          age: 27,
          experience: 5,
          position: "SF",
        },
      ],
    };
    const { app, players } = createTestApp({
      getPublicPlayerDetail: vi.fn().mockResolvedValue(detail),
    });

    const res = await supertest(app).get("/api/v1/players/123").expect(200);

    expect(res.body).toEqual({ data: detail });
    expect(players.getPublicPlayerDetail).toHaveBeenCalledWith(123);
    expect(players.getPlayerIdBySlug).not.toHaveBeenCalled();
  });

  it("resolves a slug to player details", async () => {
    const detail = { ...samplePlayer, rosters: [] };
    const { app, players } = createTestApp({
      getPlayerIdBySlug: vi.fn().mockResolvedValue(123),
      getPublicPlayerDetail: vi.fn().mockResolvedValue(detail),
    });

    const res = await supertest(app)
      .get("/api/v1/players/example-player")
      .expect(200);

    expect(res.body).toEqual({ data: detail });
    expect(players.getPlayerIdBySlug).toHaveBeenCalledWith("example-player");
    expect(players.getPublicPlayerDetail).toHaveBeenCalledWith(123);
  });

  it("matches slugs case-insensitively", async () => {
    const { app, players } = createTestApp();

    await supertest(app).get("/api/v1/players/LeBron-James").expect(404);

    expect(players.getPlayerIdBySlug).toHaveBeenCalledWith("lebron-james");
  });

  it("returns 404 for an unknown slug without loading details", async () => {
    const { app, players } = createTestApp();

    const res = await supertest(app)
      .get("/api/v1/players/nobody-here")
      .expect(404);

    expect(res.body.error.code).toBe("PLAYER_NOT_FOUND");
    expect(players.getPublicPlayerDetail).not.toHaveBeenCalled();
  });

  it.each([
    ["1.5"],
    ["-1"],
    ["0"],
    ["2147483648"],
    ["99999999999999999999"],
    ["abc_def"],
    ["-abc"],
    ["abc-"],
    ["abc--def"],
    ["a".repeat(161)],
  ])(
    "returns 400 for a malformed id or slug (%s)",
    async (id) => {
      const { app } = createTestApp();
      const res = await supertest(app)
        .get(`/api/v1/players/${id}`)
        .expect(400);

      expect(res.body.error.code).toBe("INVALID_REQUEST");
    },
  );

  it("returns 404 for the largest accepted id", async () => {
    const { app } = createTestApp();
    await supertest(app).get("/api/v1/players/2147483647").expect(404);
  });

  it("returns 404 for an unknown player", async () => {
    const { app } = createTestApp();
    const res = await supertest(app).get("/api/v1/players/999").expect(404);

    expect(res.body).toEqual({
      error: { code: "PLAYER_NOT_FOUND", message: "Player not found." },
    });
  });

  it("returns 500 with the error envelope when the query fails", async () => {
    const { app } = createTestApp({
      getPublicPlayerDetail: vi.fn().mockRejectedValue(new Error("boom")),
    });

    const res = await supertest(app).get("/api/v1/players/123").expect(500);

    expect(res.body.error.code).toBe("INTERNAL_ERROR");
  });
});

describe("GET /api/v1/players/:idOrSlug/teammates", () => {
  const teammatesPayload = {
    player: samplePlayer,
    teammates: [
      {
        player: { id: 456, slug: "teammate", name: "Teammate", position: "C" },
        shared: [
          {
            seasonYear: 2024,
            seasonLabel: "2023-24",
            team: lakers,
          },
        ],
      },
    ],
  };

  it("returns teammates for a numeric id", async () => {
    const { app, players } = createTestApp({
      getPublicTeammates: vi.fn().mockResolvedValue(teammatesPayload),
    });

    const res = await supertest(app)
      .get("/api/v1/players/123/teammates")
      .expect(200);

    expect(res.body).toEqual({ data: teammatesPayload });
    expect(res.headers["cache-control"]).toBe(PUBLIC_CACHE_CONTROL);
    expect(players.getPublicTeammates).toHaveBeenCalledWith(
      123,
      undefined,
      undefined,
    );
  });

  it("resolves a slug before loading teammates", async () => {
    const { app, players } = createTestApp({
      getPlayerIdBySlug: vi.fn().mockResolvedValue(123),
      getPublicTeammates: vi.fn().mockResolvedValue(teammatesPayload),
    });

    await supertest(app)
      .get("/api/v1/players/example-player/teammates")
      .expect(200);

    expect(players.getPlayerIdBySlug).toHaveBeenCalledWith("example-player");
    expect(players.getPublicTeammates).toHaveBeenCalledWith(
      123,
      undefined,
      undefined,
    );
  });

  it("passes a season range through to the repository", async () => {
    const { app, players } = createTestApp({
      getPublicTeammates: vi.fn().mockResolvedValue(teammatesPayload),
    });

    await supertest(app)
      .get("/api/v1/players/123/teammates?seasonMin=2000&seasonMax=2010")
      .expect(200);

    expect(players.getPublicTeammates).toHaveBeenCalledWith(123, 2000, 2010);
  });

  it("allows a single-season range", async () => {
    const { app, players } = createTestApp({
      getPublicTeammates: vi.fn().mockResolvedValue(teammatesPayload),
    });

    await supertest(app)
      .get("/api/v1/players/123/teammates?seasonMin=2020&seasonMax=2020")
      .expect(200);

    expect(players.getPublicTeammates).toHaveBeenCalledWith(123, 2020, 2020);
  });

  it("returns 404 for an unknown player", async () => {
    const { app } = createTestApp();

    const res = await supertest(app)
      .get("/api/v1/players/999/teammates")
      .expect(404);

    expect(res.body).toEqual({
      error: { code: "PLAYER_NOT_FOUND", message: "Player not found." },
    });
  });

  it("returns 404 for an unknown slug without loading teammates", async () => {
    const { app, players } = createTestApp();

    await supertest(app)
      .get("/api/v1/players/nobody-here/teammates")
      .expect(404);

    expect(players.getPublicTeammates).not.toHaveBeenCalled();
  });

  it.each([
    ["?seasonMin=2020"],
    ["?seasonMax=2020"],
    ["?seasonMin=2021&seasonMax=2020"],
    ["?seasonMin=abc&seasonMax=2020"],
    ["?seasonMin=2020&seasonMax=abcd"],
  ])("returns 400 for an invalid season range (%s)", async (qs) => {
    const { app, players } = createTestApp();

    const res = await supertest(app)
      .get(`/api/v1/players/123/teammates${qs}`)
      .expect(400);

    expect(res.body.error.code).toBe("INVALID_REQUEST");
    expect(players.getPublicTeammates).not.toHaveBeenCalled();
  });

  it.each([["1.5"], ["abc_def"], ["0"]])(
    "returns 400 for a malformed id or slug (%s)",
    async (id) => {
      const { app } = createTestApp();
      await supertest(app).get(`/api/v1/players/${id}/teammates`).expect(400);
    },
  );

  it("returns 500 with the error envelope when the query fails", async () => {
    const { app, players } = createTestApp({
      getPublicTeammates: vi.fn().mockRejectedValue(new Error("boom")),
    });

    const res = await supertest(app)
      .get("/api/v1/players/123/teammates")
      .expect(500);

    expect(res.body.error.code).toBe("INTERNAL_ERROR");
  });
});

const otherPlayer = {
  id: 456,
  slug: "other-player",
  name: "Other Player",
  position: "C",
};

const sharedStint = { seasonYear: 2024, seasonLabel: "2023-24", team: lakers };

describe("GET /api/v1/players/:idOrSlug/path/:targetIdOrSlug", () => {
  const pathPayload = {
    from: samplePlayer,
    to: otherPlayer,
    degrees: 1,
    path: [
      { player: samplePlayer, sharedWithPrevious: [] },
      { player: otherPlayer, sharedWithPrevious: [sharedStint] },
    ],
    truncated: false,
  };

  it("returns the connection path for numeric ids", async () => {
    const { app, graph } = createTestApp(
      {},
      { connectionPath: vi.fn().mockResolvedValue(pathPayload) },
    );

    const res = await supertest(app)
      .get("/api/v1/players/123/path/456")
      .expect(200);

    expect(res.body).toEqual({ data: pathPayload });
    expect(res.headers["cache-control"]).toBe(PUBLIC_CACHE_CONTROL);
    expect(graph.connectionPath).toHaveBeenCalledWith(123, 456, undefined);
  });

  it("resolves slugs and passes a season range through", async () => {
    const { app, players, graph } = createTestApp(
      {
        getPlayerIdBySlug: vi
          .fn()
          .mockImplementation(async (slug: string) =>
            slug === "example-player" ? 123 : 456,
          ),
      },
      { connectionPath: vi.fn().mockResolvedValue(pathPayload) },
    );

    await supertest(app)
      .get(
        "/api/v1/players/example-player/path/other-player?seasonMin=2000&seasonMax=2010",
      )
      .expect(200);

    expect(players.getPlayerIdBySlug).toHaveBeenCalledWith("example-player");
    expect(players.getPlayerIdBySlug).toHaveBeenCalledWith("other-player");
    expect(graph.connectionPath).toHaveBeenCalledWith(123, 456, {
      min: 2000,
      max: 2010,
    });
  });

  it("returns 200 with a null path when the players are not connected", async () => {
    const disconnected = {
      from: samplePlayer,
      to: otherPlayer,
      degrees: null,
      path: null,
      truncated: false,
    };
    const { app } = createTestApp(
      {},
      { connectionPath: vi.fn().mockResolvedValue(disconnected) },
    );

    const res = await supertest(app)
      .get("/api/v1/players/123/path/456")
      .expect(200);

    expect(res.body).toEqual({ data: disconnected });
  });

  it("returns 404 when either player is unknown", async () => {
    const { app } = createTestApp();

    const res = await supertest(app)
      .get("/api/v1/players/123/path/999")
      .expect(404);

    expect(res.body.error.code).toBe("PLAYER_NOT_FOUND");
  });

  it("returns 404 for an unknown slug without searching", async () => {
    const { app, graph } = createTestApp();

    await supertest(app)
      .get("/api/v1/players/123/path/nobody-here")
      .expect(404);

    expect(graph.connectionPath).not.toHaveBeenCalled();
  });

  it.each([["1.5/456"], ["123/abc_def"], ["0/456"]])(
    "returns 400 for a malformed id or slug (%s)",
    async (pair) => {
      const { app, graph } = createTestApp();
      await supertest(app)
        .get(`/api/v1/players/${pair.replace("/", "/path/")}`)
        .expect(400);
      expect(graph.connectionPath).not.toHaveBeenCalled();
    },
  );

  it("returns 400 for an invalid season range", async () => {
    const { app, graph } = createTestApp();

    const res = await supertest(app)
      .get("/api/v1/players/123/path/456?seasonMin=2021&seasonMax=2020")
      .expect(400);

    expect(res.body.error.code).toBe("INVALID_REQUEST");
    expect(graph.connectionPath).not.toHaveBeenCalled();
  });

  it("returns 500 with the error envelope when the search fails", async () => {
    const { app } = createTestApp(
      {},
      { connectionPath: vi.fn().mockRejectedValue(new Error("boom")) },
    );

    const res = await supertest(app)
      .get("/api/v1/players/123/path/456")
      .expect(500);

    expect(res.body.error.code).toBe("INTERNAL_ERROR");
  });
});

describe("GET /api/v1/players/:idOrSlug/common-teammates/:otherIdOrSlug", () => {
  const commonPayload = {
    player: samplePlayer,
    other: otherPlayer,
    teammates: [
      {
        player: { id: 789, slug: "common", name: "Common", position: "G" },
        sharedWithPlayer: [sharedStint],
        sharedWithOther: [sharedStint],
      },
    ],
  };

  it("returns common teammates for numeric ids", async () => {
    const { app, graph } = createTestApp(
      {},
      { commonTeammates: vi.fn().mockResolvedValue(commonPayload) },
    );

    const res = await supertest(app)
      .get("/api/v1/players/123/common-teammates/456")
      .expect(200);

    expect(res.body).toEqual({ data: commonPayload });
    expect(res.headers["cache-control"]).toBe(PUBLIC_CACHE_CONTROL);
    expect(graph.commonTeammates).toHaveBeenCalledWith(123, 456, undefined);
  });

  it("passes a season range through", async () => {
    const { app, graph } = createTestApp(
      {},
      { commonTeammates: vi.fn().mockResolvedValue(commonPayload) },
    );

    await supertest(app)
      .get(
        "/api/v1/players/123/common-teammates/456?seasonMin=2020&seasonMax=2020",
      )
      .expect(200);

    expect(graph.commonTeammates).toHaveBeenCalledWith(123, 456, {
      min: 2020,
      max: 2020,
    });
  });

  it("returns 400 when both refs resolve to the same player", async () => {
    const { app, graph } = createTestApp({
      getPlayerIdBySlug: vi.fn().mockResolvedValue(123),
    });

    const res = await supertest(app)
      .get("/api/v1/players/123/common-teammates/example-player")
      .expect(400);

    expect(res.body.error.code).toBe("INVALID_REQUEST");
    expect(graph.commonTeammates).not.toHaveBeenCalled();
  });

  it("returns 404 when either player is unknown", async () => {
    const { app } = createTestApp();

    const res = await supertest(app)
      .get("/api/v1/players/123/common-teammates/999")
      .expect(404);

    expect(res.body.error.code).toBe("PLAYER_NOT_FOUND");
  });

  it.each([["1.5/456"], ["123/abc_def"], ["123/456?seasonMin=2020"]])(
    "returns 400 for invalid input (%s)",
    async (pair) => {
      const { app, graph } = createTestApp();

      await supertest(app)
        .get(`/api/v1/players/${pair.replace("/", "/common-teammates/")}`)
        .expect(400);

      expect(graph.commonTeammates).not.toHaveBeenCalled();
    },
  );

  it("returns 500 with the error envelope when the query fails", async () => {
    const { app } = createTestApp(
      {},
      { commonTeammates: vi.fn().mockRejectedValue(new Error("boom")) },
    );

    const res = await supertest(app)
      .get("/api/v1/players/123/common-teammates/456")
      .expect(500);

    expect(res.body.error.code).toBe("INTERNAL_ERROR");
  });
});

describe("GET /api/v1/teams", () => {
  it("returns teams", async () => {
    const { app } = createTestApp({
      listTeams: vi.fn().mockResolvedValue([lakers]),
    });

    const res = await supertest(app).get("/api/v1/teams").expect(200);
    expect(res.body).toEqual({ data: [lakers] });
  });

  it("returns 500 with the error envelope when the query fails", async () => {
    const { app } = createTestApp({
      listTeams: vi.fn().mockRejectedValue(new Error("boom")),
    });

    const res = await supertest(app).get("/api/v1/teams").expect(500);
    expect(res.body.error.code).toBe("INTERNAL_ERROR");
  });
});

describe("GET /api/v1/teams/:abbreviation/roster", () => {
  it("returns a team roster for a season", async () => {
    const { app, players } = createTestApp({
      getTeamByAbbreviation: vi.fn().mockResolvedValue(lakers),
      getTeamRoster: vi.fn().mockResolvedValue([sampleRosterPlayer]),
    });

    const res = await supertest(app)
      .get("/api/v1/teams/lal/roster?season=2025")
      .expect(200);

    expect(res.body).toEqual({
      data: {
        seasonYear: 2025,
        seasonLabel: "2024-25",
        team: lakers,
        players: [sampleRosterPlayer],
      },
    });
    expect(players.getTeamByAbbreviation).toHaveBeenCalledWith("LAL");
    expect(players.getTeamRoster).toHaveBeenCalledWith(14, 2025);
  });

  it("returns 200 with an empty roster for a valid team and unknown season", async () => {
    const { app } = createTestApp({
      getTeamByAbbreviation: vi.fn().mockResolvedValue(lakers),
      getTeamRoster: vi.fn().mockResolvedValue([]),
    });

    const res = await supertest(app)
      .get("/api/v1/teams/LAL/roster?season=1999")
      .expect(200);

    expect(res.body.data.players).toEqual([]);
  });

  it.each([["LA"], ["LALX"], ["L1L"]])(
    "returns 400 for a malformed abbreviation (%s)",
    async (abbreviation) => {
      const { app } = createTestApp();
      const res = await supertest(app)
        .get(`/api/v1/teams/${abbreviation}/roster?season=2025`)
        .expect(400);

      expect(res.body.error.code).toBe("INVALID_REQUEST");
    },
  );

  it.each([["abc"], ["25"], [""]])(
    "returns 400 for a malformed season (%s)",
    async (season) => {
      const { app } = createTestApp();
      const res = await supertest(app)
        .get(`/api/v1/teams/LAL/roster?season=${season}`)
        .expect(400);

      expect(res.body.error.code).toBe("INVALID_REQUEST");
    },
  );

  it("returns 404 for an unknown team", async () => {
    const { app } = createTestApp({
      getTeamByAbbreviation: vi.fn().mockResolvedValue(null),
    });

    const res = await supertest(app)
      .get("/api/v1/teams/XXX/roster?season=2025")
      .expect(404);

    expect(res.body).toEqual({
      error: { code: "TEAM_NOT_FOUND", message: "Team not found." },
    });
  });

  it("returns 500 with the error envelope when the query fails", async () => {
    const { app } = createTestApp({
      getTeamByAbbreviation: vi.fn().mockRejectedValue(new Error("boom")),
    });

    const res = await supertest(app)
      .get("/api/v1/teams/LAL/roster?season=2025")
      .expect(500);

    expect(res.body.error.code).toBe("INTERNAL_ERROR");
  });
});

describe("GET /api/v1/teams/:abbreviation/roster/changes", () => {
  const changes = {
    team: lakers,
    seasonYear: 2025,
    seasonLabel: "2024-25",
    previousSeasonYear: 2024,
    previousSeasonLabel: "2023-24",
    arrivals: [{ player: sampleRosterPlayer, from: [] }],
    departures: [],
    retained: [],
  };

  it("returns roster changes for an uppercased abbreviation", async () => {
    const { app, teams } = createTestApp({}, {}, {
      rosterChanges: vi.fn().mockResolvedValue(changes),
    });

    const res = await supertest(app)
      .get("/api/v1/teams/lal/roster/changes?season=2025")
      .expect(200);

    expect(res.body).toEqual({ data: changes });
    expect(teams.rosterChanges).toHaveBeenCalledWith("LAL", 2025);
  });

  it.each([["LA"], ["LALX"], ["L1L"]])(
    "returns 400 for a malformed abbreviation (%s)",
    async (abbreviation) => {
      const { app, teams } = createTestApp();
      const res = await supertest(app)
        .get(`/api/v1/teams/${abbreviation}/roster/changes?season=2025`)
        .expect(400);

      expect(res.body.error.code).toBe("INVALID_REQUEST");
      expect(teams.rosterChanges).not.toHaveBeenCalled();
    },
  );

  it.each([[""], ["?season=abc"], ["?season=25"]])(
    "returns 400 for a missing or malformed season (%s)",
    async (query) => {
      const { app } = createTestApp();
      const res = await supertest(app)
        .get(`/api/v1/teams/LAL/roster/changes${query}`)
        .expect(400);

      expect(res.body.error.code).toBe("INVALID_REQUEST");
    },
  );

  it("returns 404 for an unknown team", async () => {
    const { app } = createTestApp();

    const res = await supertest(app)
      .get("/api/v1/teams/XXX/roster/changes?season=2025")
      .expect(404);

    expect(res.body).toEqual({
      error: { code: "TEAM_NOT_FOUND", message: "Team not found." },
    });
  });

  it("returns 500 with the error envelope when the query fails", async () => {
    const { app } = createTestApp({}, {}, {
      rosterChanges: vi.fn().mockRejectedValue(new Error("boom")),
    });

    const res = await supertest(app)
      .get("/api/v1/teams/LAL/roster/changes?season=2025")
      .expect(500);

    expect(res.body.error.code).toBe("INTERNAL_ERROR");
  });
});

describe("GET /api/v1/teams/:abbreviation/players", () => {
  const franchise = {
    team: lakers,
    franchiseTeams: [lakers],
    players: [
      {
        player: samplePlayer,
        seasonCount: 1,
        firstSeason: { seasonYear: 2025, seasonLabel: "2024-25" },
        lastSeason: { seasonYear: 2025, seasonLabel: "2024-25" },
        seasons: [{ seasonYear: 2025, seasonLabel: "2024-25", team: lakers }],
      },
    ],
  };

  it("returns the franchise's players for an uppercased abbreviation", async () => {
    const { app, teams } = createTestApp({}, {}, {
      franchisePlayers: vi.fn().mockResolvedValue(franchise),
    });

    const res = await supertest(app)
      .get("/api/v1/teams/lal/players")
      .expect(200);

    expect(res.body).toEqual({ data: franchise });
    expect(teams.franchisePlayers).toHaveBeenCalledWith("LAL", undefined);
  });

  it("passes a season range through", async () => {
    const { app, teams } = createTestApp({}, {}, {
      franchisePlayers: vi.fn().mockResolvedValue(franchise),
    });

    await supertest(app)
      .get("/api/v1/teams/LAL/players?seasonMin=2000&seasonMax=2010")
      .expect(200);

    expect(teams.franchisePlayers).toHaveBeenCalledWith("LAL", {
      min: 2000,
      max: 2010,
    });
  });

  it.each([["LA"], ["LALX"], ["L1L"]])(
    "returns 400 for a malformed abbreviation (%s)",
    async (abbreviation) => {
      const { app, teams } = createTestApp();
      const res = await supertest(app)
        .get(`/api/v1/teams/${abbreviation}/players`)
        .expect(400);

      expect(res.body.error.code).toBe("INVALID_REQUEST");
      expect(teams.franchisePlayers).not.toHaveBeenCalled();
    },
  );

  it.each([["seasonMin=2010"], ["seasonMin=2010&seasonMax=2000"]])(
    "returns 400 for an invalid season range (%s)",
    async (query) => {
      const { app } = createTestApp();
      const res = await supertest(app)
        .get(`/api/v1/teams/LAL/players?${query}`)
        .expect(400);

      expect(res.body.error.code).toBe("INVALID_REQUEST");
    },
  );

  it("returns 404 for an unknown team", async () => {
    const { app } = createTestApp();

    const res = await supertest(app)
      .get("/api/v1/teams/XXX/players")
      .expect(404);

    expect(res.body).toEqual({
      error: { code: "TEAM_NOT_FOUND", message: "Team not found." },
    });
  });

  it("returns 500 with the error envelope when the query fails", async () => {
    const { app } = createTestApp({}, {}, {
      franchisePlayers: vi.fn().mockRejectedValue(new Error("boom")),
    });

    const res = await supertest(app)
      .get("/api/v1/teams/LAL/players")
      .expect(500);

    expect(res.body.error.code).toBe("INTERNAL_ERROR");
  });
});

describe("GET /api/v1/seasons", () => {
  it("returns season years with labels", async () => {
    const { app } = createTestApp({
      getSeasons: vi.fn().mockResolvedValue([2025, 2024]),
    });

    const res = await supertest(app).get("/api/v1/seasons").expect(200);
    expect(res.body).toEqual({
      data: [
        { seasonYear: 2025, seasonLabel: "2024-25" },
        { seasonYear: 2024, seasonLabel: "2023-24" },
      ],
    });
  });

  it("returns 500 with the error envelope when the query fails", async () => {
    const { app } = createTestApp({
      getSeasons: vi.fn().mockRejectedValue(new Error("boom")),
    });

    const res = await supertest(app).get("/api/v1/seasons").expect(500);
    expect(res.body.error.code).toBe("INTERNAL_ERROR");
  });
});

describe("GET /api/v1/seasons/:year/rosters", () => {
  it("returns every team roster for the season", async () => {
    const { app, players } = createTestApp({
      getSeasonRosters: vi
        .fn()
        .mockResolvedValue([{ team: lakers, players: [sampleRosterPlayer] }]),
    });

    const res = await supertest(app)
      .get("/api/v1/seasons/2025/rosters")
      .expect(200);

    expect(res.body).toEqual({
      data: {
        seasonYear: 2025,
        seasonLabel: "2024-25",
        teams: [{ team: lakers, players: [sampleRosterPlayer] }],
      },
    });
    expect(players.getSeasonRosters).toHaveBeenCalledWith(2025);
  });

  it("returns 200 with no teams for a season without rosters", async () => {
    const { app } = createTestApp();

    const res = await supertest(app)
      .get("/api/v1/seasons/1900/rosters")
      .expect(200);

    expect(res.body.data).toEqual({
      seasonYear: 1900,
      seasonLabel: "1899-00",
      teams: [],
    });
  });

  it.each([["abc"], ["25"], ["20250"], ["0000"]])(
    "returns 400 for a malformed year (%s)",
    async (year) => {
      const { app, players } = createTestApp();
      const res = await supertest(app)
        .get(`/api/v1/seasons/${year}/rosters`)
        .expect(400);

      expect(res.body.error.code).toBe("INVALID_REQUEST");
      expect(players.getSeasonRosters).not.toHaveBeenCalled();
    },
  );

  it("returns 500 with the error envelope when the query fails", async () => {
    const { app } = createTestApp({
      getSeasonRosters: vi.fn().mockRejectedValue(new Error("boom")),
    });

    const res = await supertest(app)
      .get("/api/v1/seasons/2025/rosters")
      .expect(500);

    expect(res.body.error.code).toBe("INTERNAL_ERROR");
  });
});

describe("unknown public API paths", () => {
  it("returns the JSON error envelope for an unknown path", async () => {
    const { app } = createTestApp();

    const res = await supertest(app).get("/api/v1/nope").expect(404);

    expect(res.body).toEqual({
      error: { code: "INVALID_REQUEST", message: "Unknown endpoint." },
    });
    expect(res.headers["cache-control"]).toBeUndefined();
  });

  it("returns the envelope for unmatched methods on known paths", async () => {
    const { app } = createTestApp();

    const res = await supertest(app).post("/api/v1/teams").expect(404);

    expect(res.body.error.code).toBe("INVALID_REQUEST");
  });
});

describe("GET /api/v1/meta", () => {
  it("returns the dataset meta", async () => {
    const { app } = createTestApp();

    const res = await supertest(app).get("/api/v1/meta").expect(200);

    expect(res.body).toEqual({ data: sampleMeta });
    expect(res.headers["cache-control"]).toBe(PUBLIC_CACHE_CONTROL);
  });

  it("returns 500 when the dataset cannot be described", async () => {
    const { app } = createTestApp({}, {}, {}, {
      meta: vi.fn().mockRejectedValue(new Error("boom")),
    });

    const res = await supertest(app).get("/api/v1/meta").expect(500);

    expect(res.body.error.code).toBe("INTERNAL_ERROR");
    expect(res.headers["cache-control"]).toBeUndefined();
  });
});

describe("public API caching", () => {
  it("sets a public cache header on successful responses", async () => {
    const { app } = createTestApp({
      listTeams: vi.fn().mockResolvedValue([lakers]),
    });

    const res = await supertest(app).get("/api/v1/teams").expect(200);
    expect(res.headers["cache-control"]).toBe(PUBLIC_CACHE_CONTROL);
  });

  it("does not cache error responses", async () => {
    const { app } = createTestApp();

    const notFound = await supertest(app)
      .get("/api/v1/players/999")
      .expect(404);
    expect(notFound.headers["cache-control"]).toBeUndefined();

    const badRequest = await supertest(app)
      .get("/api/v1/players/abc_def")
      .expect(400);
    expect(badRequest.headers["cache-control"]).toBeUndefined();
  });

  it("does not cache server errors", async () => {
    const { app } = createTestApp({
      getSeasons: vi.fn().mockRejectedValue(new Error("boom")),
    });

    const res = await supertest(app).get("/api/v1/seasons").expect(500);
    expect(res.headers["cache-control"]).toBeUndefined();
  });
});

describe("public API conditional requests", () => {
  it("tags successful responses with the dataset ETag", async () => {
    const { app } = createTestApp({
      listTeams: vi.fn().mockResolvedValue([lakers]),
    });

    const res = await supertest(app).get("/api/v1/teams").expect(200);

    expect(res.headers.etag).toBe(sampleEtag);
  });

  it("answers a matching If-None-Match with 304 without querying", async () => {
    const { app, players } = createTestApp();

    const res = await supertest(app)
      .get("/api/v1/teams")
      .set("If-None-Match", sampleEtag)
      .expect(304);

    expect(res.headers.etag).toBe(sampleEtag);
    expect(res.headers["cache-control"]).toBe(PUBLIC_CACHE_CONTROL);
    expect(players.listTeams).not.toHaveBeenCalled();
  });

  it("matches a validator inside an If-None-Match list", async () => {
    const { app } = createTestApp();

    await supertest(app)
      .get("/api/v1/seasons")
      .set("If-None-Match", `W/"stale-build0", ${sampleEtag}`)
      .expect(304);
  });

  it("serves a full response for a stale validator", async () => {
    const { app, players } = createTestApp({
      listTeams: vi.fn().mockResolvedValue([lakers]),
    });

    const res = await supertest(app)
      .get("/api/v1/teams")
      .set("If-None-Match", 'W/"stale-build0"')
      .expect(200);

    expect(res.body).toEqual({ data: [lakers] });
    expect(players.listTeams).toHaveBeenCalledTimes(1);
  });

  it("does not short-circuit a wildcard If-None-Match for a missing resource", async () => {
    const { app } = createTestApp();

    await supertest(app)
      .get("/api/v1/players/999")
      .set("If-None-Match", "*")
      .expect(404);
  });

  it("does not tag error responses", async () => {
    const { app } = createTestApp();

    const res = await supertest(app).get("/api/v1/players/999").expect(404);

    expect(res.headers.etag).not.toBe(sampleEtag);
  });

  it("still serves data when the dataset version is unavailable", async () => {
    const { app } = createTestApp(
      { listTeams: vi.fn().mockResolvedValue([lakers]) },
      {},
      {},
      { etag: vi.fn().mockRejectedValue(new Error("db down")) },
    );

    const res = await supertest(app).get("/api/v1/teams").expect(200);

    expect(res.body).toEqual({ data: [lakers] });
    expect(res.headers.etag).not.toBe(sampleEtag);
  });
});
