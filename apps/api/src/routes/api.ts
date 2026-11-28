import { Router, Request, Response } from "express";
import type {
  PlayersRepository,
  SoloRepository,
  StatsRepository,
} from "@repo/database";
import type { GamePlayerSearchQueries } from "../services/publicSearch/PublicSearchService";
import { parseTimezone, parseWindowDays } from "../serverUtils";

export type VersionInfo = {
  version: string | null;
  sha: string | null;
  builtAt: string | null;
};

type ApiRouterDependencies = {
  players: PlayersRepository;
  stats: StatsRepository;
  solo: SoloRepository;
  search: GamePlayerSearchQueries;
  versionInfo?: VersionInfo;
};

const UNKNOWN_VERSION: VersionInfo = { version: null, sha: null, builtAt: null };

export const DEFAULT_PLAYER_SEARCH_LIMIT = 20;

export function createApiRouter(dependencies: ApiRouterDependencies): Router {
  const router = Router();
  const {
    players,
    stats,
    solo,
    search,
    versionInfo = UNKNOWN_VERSION,
  } = dependencies;

  router.get("/api/players/search", async (req: Request, res: Response) => {
    const { q } = req.query;

    if (
      q === undefined ||
      q === null ||
      typeof q !== "string" ||
      q.trim() === ""
    ) {
      return res.status(400).json({
        error: 'Query parameter "q" is required and must not be empty.',
      });
    }

    const seasons = parseSeasonWindow(req.query.seasonMin, req.query.seasonMax);
    if (seasons === null) {
      return res.status(400).json({
        error:
          'Query parameters "seasonMin" and "seasonMax" must both be four-digit years with seasonMin <= seasonMax.',
      });
    }

    try {
      res.json(
        await search.searchWithCareerSpan({
          query: q.trim(),
          seasons,
          limit: parseLimit(req.query.limit, DEFAULT_PLAYER_SEARCH_LIMIT),
        }),
      );
    } catch (error) {
      console.error("Database query error:", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  router.get("/api/players/random", async (req: Request, res: Response) => {
    try {
      const player = await players.getRandomPlayer();
      res.json(player);
    } catch (error) {
      console.error("Database query error:", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  router.get("/health", (req: Request, res: Response) => {
    res.json({ status: "OK", timestamp: new Date().toISOString() });
  });

  router.get("/api/version", (_req: Request, res: Response) => {
    res.json(versionInfo);
  });

  router.get("/api/seasons", async (_req: Request, res: Response) => {
    try {
      res.json(await players.getSeasons());
    } catch (error) {
      console.error("Seasons query error:", error);
      res.status(500).json({ error: "Failed to fetch seasons" });
    }
  });

  router.get("/api/stats", async (req: Request, res: Response) => {
    const windowDays = parseWindowDays(req.query.windowDays);
    const timezone = parseTimezone(req.query.tz);

    try {
      res.json(await stats.getStats(windowDays, timezone));
    } catch (error) {
      console.error("Stats query error:", error);
      res.status(500).json({ error: "Failed to fetch stats" });
    }
  });

  router.get("/api/solo/leaderboard", async (req: Request, res: Response) => {
    const windowDays = parseWindowDays(req.query.windowDays);
    const timezone = parseTimezone(req.query.tz);
    const limit = parseLimit(req.query.limit, 10);

    try {
      res.json(await solo.getSoloLeaderboard(windowDays, timezone, limit));
    } catch (error) {
      console.error("Solo leaderboard query error:", error);
      res.status(500).json({ error: "Failed to fetch solo leaderboard" });
    }
  });

  router.get("/api/solo/best", async (req: Request, res: Response) => {
    const userId = typeof req.query.userId === "string" ? req.query.userId.trim() : "";
    if (!/^[a-zA-Z0-9-]{8,64}$/.test(userId)) {
      return res.status(400).json({
        error: 'Query parameter "userId" is required and must be valid.',
      });
    }

    try {
      res.json({ userId, bestStreak: await solo.getSoloBest(userId) });
    } catch (error) {
      console.error("Solo best query error:", error);
      res.status(500).json({ error: "Failed to fetch solo best" });
    }
  });

  return router;
}

const parseLimit = (value: unknown, fallback: number): number => {
  const parsed =
    typeof value === "string" ? Number.parseInt(value, 10) : Number.NaN;
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(parsed, 1), 50);
};

const parseSeasonYear = (value: unknown): number | null =>
  typeof value === "string" && /^\d{4}$/.test(value)
    ? Number.parseInt(value, 10)
    : null;

const parseSeasonWindow = (
  rawMin: unknown,
  rawMax: unknown,
): { min: number; max: number } | undefined | null => {
  if (rawMin === undefined && rawMax === undefined) return undefined;
  const min = parseSeasonYear(rawMin);
  const max = parseSeasonYear(rawMax);
  if (min === null || max === null || min > max) return null;
  return { min, max };
};
