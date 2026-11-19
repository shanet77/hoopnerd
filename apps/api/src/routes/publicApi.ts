import { Router, Request, Response, NextFunction } from "express";
import type { PlayersRepository } from "@repo/database";
import type { PublicGraphQueries } from "../services/publicGraph/PublicGraphService";
import type { PublicTeamQueries } from "../services/publicTeams/PublicTeamService";
import type { PublicDatasetQueries } from "../services/publicDataset/PublicDatasetService";
import type { PublicSearchQueries } from "../services/publicSearch/PublicSearchService";
import { formatSeasonLabel } from "@repo/types";
import type {
  ApiError,
  PublicApiErrorCode,
  PublicSeason,
  PublicSeasonRosters,
  PublicTeamRoster,
} from "@repo/types";

type PublicApiRouterDependencies = {
  players: PlayersRepository;
  graph: PublicGraphQueries;
  teams: PublicTeamQueries;
  dataset: PublicDatasetQueries;
  search: PublicSearchQueries;
};

export const DEFAULT_SEARCH_LIMIT = 20;
export const MAX_SEARCH_LIMIT = 50;
export const PUBLIC_CACHE_CONTROL =
  "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400";

export const INT4_MAX = 2_147_483_647;
export const MAX_SLUG_LENGTH = 160;

const ABBREVIATION_MESSAGE =
  'Path parameter "abbreviation" must be a three-letter team code.';

const SEASON_MESSAGE =
  'Query parameter "season" must be a four-digit season year.';

const SEARCH_FILTER_MESSAGE =
  'Query parameter "q" is required and must not be empty unless "team", "season", "seasonMin"/"seasonMax" or "active" is given.';

const SEARCH_TEAM_MESSAGE =
  'Query parameter "team" must be a three-letter team code.';

const SEARCH_SEASON_MESSAGE =
  'Use either "season" or "seasonMin"/"seasonMax", not both.';

const SEARCH_ACTIVE_MESSAGE =
  'Query parameter "active" must be "true" or "false".';

const SEASON_RANGE_MESSAGE =
  'Query parameters "seasonMin" and "seasonMax" must both be four-digit season years when present, and seasonMin must not be later than seasonMax.';

/**
 * Creates the versioned, read-only public API router. Mount at `/api/v1`.
 */
export function createPublicApiRouter(
  dependencies: PublicApiRouterDependencies,
): Router {
  const router = Router();
  const { players, graph, teams, dataset, search } = dependencies;

  router.use(async (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    try {
      res.set("ETag", await dataset.etag());
    } catch {
      return next();
    }
    if (req.get("If-None-Match")?.trim() !== "*" && req.fresh) {
      res.set("Cache-Control", PUBLIC_CACHE_CONTROL).status(304).end();
      return;
    }
    next();
  });

  router.get("/meta", async (_req: Request, res: Response) => {
    try {
      sendData(res, await dataset.meta());
    } catch (error) {
      handleDatabaseError(res, error, "Public dataset meta query error");
    }
  });

  router.get("/players", async (_req: Request, res: Response) => {
    try {
      sendData(res, await search.listPlayers());
    } catch (error) {
      handleDatabaseError(res, error, "Public player list query error");
    }
  });

  router.get("/players/search", async (req: Request, res: Response) => {
    const rawQuery = req.query.q;
    if (rawQuery !== undefined && typeof rawQuery !== "string") {
      return sendError(res, 400, "INVALID_REQUEST", SEARCH_FILTER_MESSAGE);
    }
    const query = rawQuery?.trim() || undefined;

    const limit = parseSearchLimit(req.query.limit);
    if (limit === null) {
      return sendError(
        res,
        400,
        "INVALID_REQUEST",
        `Query parameter "limit" must be an integer between 1 and ${MAX_SEARCH_LIMIT}.`,
      );
    }

    const team =
      req.query.team === undefined
        ? undefined
        : parseTeamAbbreviation(req.query.team);
    if (team === null) {
      return sendError(res, 400, "INVALID_REQUEST", SEARCH_TEAM_MESSAGE);
    }

    const seasons = parseSearchSeasons(req.query);
    if (typeof seasons === "string") {
      return sendError(res, 400, "INVALID_REQUEST", seasons);
    }

    const active = parseOptionalBoolean(req.query.active);
    if (active === null) {
      return sendError(res, 400, "INVALID_REQUEST", SEARCH_ACTIVE_MESSAGE);
    }

    if (
      query === undefined &&
      team === undefined &&
      seasons === undefined &&
      active === undefined
    ) {
      return sendError(res, 400, "INVALID_REQUEST", SEARCH_FILTER_MESSAGE);
    }

    try {
      const data = await search.searchPlayers({
        query,
        team,
        seasons,
        active,
        limit,
      });
      if (data === null) {
        return sendError(res, 404, "TEAM_NOT_FOUND", "Team not found.");
      }
      sendData(res, data);
    } catch (error) {
      handleDatabaseError(res, error, "Public player search query error");
    }
  });

  router.get("/players/:idOrSlug", async (req: Request, res: Response) => {
    const ref = parsePlayerRef(req.params.idOrSlug);
    if (ref === null) {
      return sendError(
        res,
        400,
        "INVALID_REQUEST",
        'Path parameter "idOrSlug" must be a positive integer id or a player slug.',
      );
    }

    try {
      const id = await resolvePlayerId(players, ref);
      const player =
        id === null ? null : await players.getPublicPlayerDetail(id);
      if (player === null) {
        return sendError(res, 404, "PLAYER_NOT_FOUND", "Player not found.");
      }
      sendData(res, player);
    } catch (error) {
      handleDatabaseError(res, error, "Public player detail query error");
    }
  });

  router.get(
    "/players/:idOrSlug/teammates",
    async (req: Request, res: Response) => {
      const ref = parsePlayerRef(req.params.idOrSlug);
      if (ref === null) {
        return sendError(
          res,
          400,
          "INVALID_REQUEST",
          'Path parameter "idOrSlug" must be a positive integer id or a player slug.',
        );
      }

      const range = parseSeasonRange(req.query);
      if (range === null) {
        return sendError(res, 400, "INVALID_REQUEST", SEASON_RANGE_MESSAGE);
      }

      try {
        const id = await resolvePlayerId(players, ref);
        if (id === null) {
          return sendError(res, 404, "PLAYER_NOT_FOUND", "Player not found.");
        }
        const teammates = await players.getPublicTeammates(
          id,
          range?.min,
          range?.max,
        );
        if (teammates === null) {
          return sendError(res, 404, "PLAYER_NOT_FOUND", "Player not found.");
        }
        sendData(res, teammates);
      } catch (error) {
        handleDatabaseError(res, error, "Public player teammates query error");
      }
    },
  );

  router.get(
    "/players/:idOrSlug/path/:targetIdOrSlug",
    async (req: Request, res: Response) => {
      const from = parsePlayerRef(req.params.idOrSlug);
      const to = parsePlayerRef(req.params.targetIdOrSlug);
      if (from === null || to === null) {
        return sendError(
          res,
          400,
          "INVALID_REQUEST",
          'Path parameters "idOrSlug" and "targetIdOrSlug" must each be a positive integer id or a player slug.',
        );
      }

      const range = parseSeasonRange(req.query);
      if (range === null) {
        return sendError(res, 400, "INVALID_REQUEST", SEASON_RANGE_MESSAGE);
      }

      try {
        const [fromId, toId] = await Promise.all([
          resolvePlayerId(players, from),
          resolvePlayerId(players, to),
        ]);
        const connection =
          fromId === null || toId === null
            ? null
            : await graph.connectionPath(fromId, toId, range);
        if (connection === null) {
          return sendError(res, 404, "PLAYER_NOT_FOUND", "Player not found.");
        }
        sendData(res, connection);
      } catch (error) {
        handleDatabaseError(res, error, "Public connection path query error");
      }
    },
  );

  router.get(
    "/players/:idOrSlug/common-teammates/:otherIdOrSlug",
    async (req: Request, res: Response) => {
      const player = parsePlayerRef(req.params.idOrSlug);
      const other = parsePlayerRef(req.params.otherIdOrSlug);
      if (player === null || other === null) {
        return sendError(
          res,
          400,
          "INVALID_REQUEST",
          'Path parameters "idOrSlug" and "otherIdOrSlug" must each be a positive integer id or a player slug.',
        );
      }

      const range = parseSeasonRange(req.query);
      if (range === null) {
        return sendError(res, 400, "INVALID_REQUEST", SEASON_RANGE_MESSAGE);
      }

      try {
        const [playerId, otherId] = await Promise.all([
          resolvePlayerId(players, player),
          resolvePlayerId(players, other),
        ]);
        if (playerId !== null && playerId === otherId) {
          return sendError(
            res,
            400,
            "INVALID_REQUEST",
            "Common teammates require two different players.",
          );
        }
        const common =
          playerId === null || otherId === null
            ? null
            : await graph.commonTeammates(playerId, otherId, range);
        if (common === null) {
          return sendError(res, 404, "PLAYER_NOT_FOUND", "Player not found.");
        }
        sendData(res, common);
      } catch (error) {
        handleDatabaseError(res, error, "Public common teammates query error");
      }
    },
  );

  router.get("/teams", async (_req: Request, res: Response) => {
    try {
      const data = await players.listTeams();
      sendData(res, data);
    } catch (error) {
      handleDatabaseError(res, error, "Public teams query error");
    }
  });

  router.get(
    "/teams/:abbreviation/roster",
    async (req: Request, res: Response) => {
      const abbreviation = parseTeamAbbreviation(req.params.abbreviation);
      if (abbreviation === null) {
        return sendError(res, 400, "INVALID_REQUEST", ABBREVIATION_MESSAGE);
      }

      const seasonYear = parseSeasonYear(req.query.season);
      if (seasonYear === null) {
        return sendError(res, 400, "INVALID_REQUEST", SEASON_MESSAGE);
      }

      try {
        const team = await players.getTeamByAbbreviation(abbreviation);
        if (team === null) {
          return sendError(res, 404, "TEAM_NOT_FOUND", "Team not found.");
        }

        const rosterPlayers = await players.getTeamRoster(team.id, seasonYear);
        const roster: PublicTeamRoster = {
          seasonYear,
          seasonLabel: formatSeasonLabel(seasonYear),
          team,
          players: rosterPlayers,
        };
        sendData(res, roster);
      } catch (error) {
        handleDatabaseError(res, error, "Public team roster query error");
      }
    },
  );

  router.get(
    "/teams/:abbreviation/roster/changes",
    async (req: Request, res: Response) => {
      const abbreviation = parseTeamAbbreviation(req.params.abbreviation);
      if (abbreviation === null) {
        return sendError(res, 400, "INVALID_REQUEST", ABBREVIATION_MESSAGE);
      }

      const seasonYear = parseSeasonYear(req.query.season);
      if (seasonYear === null) {
        return sendError(res, 400, "INVALID_REQUEST", SEASON_MESSAGE);
      }

      try {
        const changes = await teams.rosterChanges(abbreviation, seasonYear);
        if (changes === null) {
          return sendError(res, 404, "TEAM_NOT_FOUND", "Team not found.");
        }
        sendData(res, changes);
      } catch (error) {
        handleDatabaseError(res, error, "Public roster changes query error");
      }
    },
  );

  router.get(
    "/teams/:abbreviation/players",
    async (req: Request, res: Response) => {
      const abbreviation = parseTeamAbbreviation(req.params.abbreviation);
      if (abbreviation === null) {
        return sendError(res, 400, "INVALID_REQUEST", ABBREVIATION_MESSAGE);
      }

      const range = parseSeasonRange(req.query);
      if (range === null) {
        return sendError(res, 400, "INVALID_REQUEST", SEASON_RANGE_MESSAGE);
      }

      try {
        const franchise = await teams.franchisePlayers(abbreviation, range);
        if (franchise === null) {
          return sendError(res, 404, "TEAM_NOT_FOUND", "Team not found.");
        }
        sendData(res, franchise);
      } catch (error) {
        handleDatabaseError(res, error, "Public franchise players query error");
      }
    },
  );

  router.get("/seasons", async (_req: Request, res: Response) => {
    try {
      const seasonYears = await players.getSeasons();
      const data: PublicSeason[] = seasonYears.map((seasonYear) => ({
        seasonYear,
        seasonLabel: formatSeasonLabel(seasonYear),
      }));
      sendData(res, data);
    } catch (error) {
      handleDatabaseError(res, error, "Public seasons query error");
    }
  });

  router.get("/seasons/:year/rosters", async (req: Request, res: Response) => {
    const seasonYear = parseSeasonYear(req.params.year);
    if (seasonYear === null) {
      return sendError(
        res,
        400,
        "INVALID_REQUEST",
        'Path parameter "year" must be a four-digit season year.',
      );
    }

    try {
      const teams = await players.getSeasonRosters(seasonYear);
      const data: PublicSeasonRosters = {
        seasonYear,
        seasonLabel: formatSeasonLabel(seasonYear),
        teams,
      };
      sendData(res, data);
    } catch (error) {
      handleDatabaseError(res, error, "Public season rosters query error");
    }
  });

  router.use((_req: Request, res: Response) => {
    sendError(res, 404, "INVALID_REQUEST", "Unknown endpoint.");
  });

  return router;
}

const sendData = <T>(res: Response, data: T): void => {
  res.set("Cache-Control", PUBLIC_CACHE_CONTROL);
  res.json({ data });
};

const sendError = (
  res: Response,
  status: number,
  code: PublicApiErrorCode,
  message: string,
): void => {
  const body: ApiError = { error: { code, message } };
  res.removeHeader("ETag");
  res.status(status).json(body);
};

const handleDatabaseError = (
  res: Response,
  error: unknown,
  context: string,
): void => {
  console.error(`${context}:`, error);
  sendError(res, 500, "INTERNAL_ERROR", "Internal server error.");
};

const parsePositiveInt = (value: unknown): number | null => {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  const parsed = Number.parseInt(value, 10);
  return parsed > 0 && parsed <= INT4_MAX ? parsed : null;
};

const parsePlayerRef = (value: unknown): number | string | null => {
  if (typeof value !== "string") return null;
  if (/^\d+$/.test(value)) return parsePositiveInt(value);
  const slug = value.toLowerCase();
  if (slug.length > MAX_SLUG_LENGTH) return null;
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ? slug : null;
};

const parseTeamAbbreviation = (value: unknown): string | null =>
  typeof value === "string" && /^[A-Za-z]{3}$/.test(value)
    ? value.toUpperCase()
    : null;

const parseSeasonYear = (value: unknown): number | null => {
  if (typeof value !== "string" || !/^\d{4}$/.test(value)) return null;
  const parsed = Number.parseInt(value, 10);
  return parsed > 0 ? parsed : null;
};

const parseSeasonRange = (
  query: Request["query"],
): { min: number; max: number } | undefined | null => {
  if (query.seasonMin === undefined && query.seasonMax === undefined) {
    return undefined;
  }
  const min = parseSeasonYear(query.seasonMin);
  const max = parseSeasonYear(query.seasonMax);
  if (min === null || max === null || min > max) return null;
  return { min, max };
};

const resolvePlayerId = async (
  players: PlayersRepository,
  ref: number | string,
): Promise<number | null> =>
  typeof ref === "number" ? ref : players.getPlayerIdBySlug(ref);

const parseSearchLimit = (value: unknown): number | null => {
  if (value === undefined) return DEFAULT_SEARCH_LIMIT;
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  const parsed = Number.parseInt(value, 10);
  if (parsed < 1 || parsed > MAX_SEARCH_LIMIT) return null;
  return parsed;
};

const parseSearchSeasons = (
  query: Request["query"],
): { min: number; max: number } | undefined | string => {
  const hasRange =
    query.seasonMin !== undefined || query.seasonMax !== undefined;
  if (query.season === undefined) {
    if (!hasRange) return undefined;
    return parseSeasonRange(query) ?? SEASON_RANGE_MESSAGE;
  }
  if (hasRange) return SEARCH_SEASON_MESSAGE;
  const seasonYear = parseSeasonYear(query.season);
  if (seasonYear === null) return SEASON_MESSAGE;
  return { min: seasonYear, max: seasonYear };
};

const parseOptionalBoolean = (value: unknown): boolean | undefined | null => {
  if (value === undefined) return undefined;
  if (value === "true") return true;
  if (value === "false") return false;
  return null;
};
