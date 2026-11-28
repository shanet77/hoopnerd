import express, { type Express, type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import { Server as HttpServer } from "http";
import databasePool, {
  createFranchiseResolver,
  createPgRepositories,
  RosterGraphPlayersRepository,
} from "@repo/database";
import type { Repositories } from "@repo/database";
import { CpuEngine } from "./services/CpuEngine";
import { buildAllowedOrigins, buildCorsConfig, buildPublicCorsConfig, DisallowedOriginError, isPublicApiPath, resolveBuildId } from "./serverUtils";
import { MatchEngine } from "./services/match/MatchEngine";
import { SoloEngine } from "./services/solo/SoloEngine";
import { SocketMatchEventSink } from "./socket/MatchSocketAdapter";
import { createSocketIOServer, setupSocketIO } from "./socket";
import { createApiRouter } from "./routes/api";
import { createPublicApiRouter } from "./routes/publicApi";
import { createDocsRouter, OPENAPI_SPEC_PATH } from "./routes/docs";
import { readFileSync } from "fs";
import path from "path";
import { ConnectionSolver } from "./services/puzzle/ConnectionSolver";
import { PublicGraphService } from "./services/publicGraph/PublicGraphService";
import { PublicTeamService } from "./services/publicTeams/PublicTeamService";
import { PublicDatasetService } from "./services/publicDataset/PublicDatasetService";
import { PublicSearchService } from "./services/publicSearch/PublicSearchService";
import { createRateLimiter, parseInternalToken, parseRateLimitMax } from "./middleware/rateLimit";

type CreateServerDependencies = {
  repositories?: Repositories;
  openApiSpec?: string;
  buildId?: string;
};

const DEFAULT_OPENAPI_SPEC_FILE = path.resolve(__dirname, "../openapi.yaml");

/**
 * Composition root – wires all dependencies together.
 */
export const createServer = (
  dependencies: CreateServerDependencies = {},
): {
  app: Express;
  server: HttpServer;
  matchEngine: MatchEngine;
  soloEngine: SoloEngine;
  /** Preloads in-memory caches so the first game doesn't pay for them. */
  warmUp: () => Promise<void>;
} => {
  const app = express();
  const server = new HttpServer(app);
  const { repositories, warmUp } = dependencies.repositories
    ? { repositories: dependencies.repositories, warmUp: async () => {} }
    : createProductionRepositories();
  const { players, stats, gameStates, solo } = repositories;
  const dataset = new PublicDatasetService({
    dataset: repositories.dataset,
    buildId: dependencies.buildId ?? resolveBuildId(process.env.GIT_SHA),
  });

  const allowedOrigins = buildAllowedOrigins(
    process.env.NODE_ENV,
    process.env.CORS_ORIGIN,
  );

  app.disable("x-powered-by");
  if (process.env.NODE_ENV === "production") {
    app.set("trust proxy", 1);
  }

  const publicCors = cors(buildPublicCorsConfig());
  const legacyCors = cors(buildCorsConfig(allowedOrigins));

  app.use("/api/v1", publicCors);
  app.use(OPENAPI_SPEC_PATH, publicCors);
  app.use(
    createDocsRouter({
      spec:
        dependencies.openApiSpec ??
        readFileSync(DEFAULT_OPENAPI_SPEC_FILE, "utf8"),
    }),
  );
  app.use((req, res, next) => {
    if (isPublicApiPath(req.path)) {
      next();
      return;
    }
    legacyCors(req, res, next);
  });
  app.use(express.json());

  app.use(
    "/api",
    createRateLimiter({
      limit: parseRateLimitMax(process.env.RATE_LIMIT_MAX),
      internalToken: parseInternalToken(process.env.INTERNAL_API_TOKEN),
    }),
  );
  const resolveFranchise = createFranchiseResolver();
  const search = new PublicSearchService({ source: players, resolveFranchise });
  app.use(createApiRouter({ players, stats, solo, search }));
  const solver = new ConnectionSolver(players);
  const graph = new PublicGraphService({ players, solver });
  const teams = new PublicTeamService({ players, resolveFranchise });
  app.use(
    "/api/v1",
    createPublicApiRouter({ players, graph, teams, dataset, search }),
  );

  app.use(
    (error: unknown, _req: Request, res: Response, next: NextFunction) => {
      if (error instanceof DisallowedOriginError) {
        res.status(403).json({
          error: { code: "FORBIDDEN", message: "Origin not allowed." },
        });
        return;
      }
      next(error);
    },
  );

  const io = createSocketIOServer(server, allowedOrigins);

  // CPU mode (enabled by default, disable with ENABLE_CPU_MODE=false)
  const enableCpuMode = process.env.ENABLE_CPU_MODE !== "false";
  const matchEngine = new MatchEngine({
    players,
    stats,
    gameStates,
    sink: new SocketMatchEventSink(io),
    cpuEngine: enableCpuMode ? new CpuEngine({ players }) : undefined,
  });

  const soloEngine = new SoloEngine({ players, gameStates, solo, solver });

  setupSocketIO(io, matchEngine, enableCpuMode, soloEngine);

  return {
    app,
    server,
    matchEngine,
    soloEngine,
    warmUp: async () => {
      await Promise.all([warmUp(), dataset.meta(), search.warm()]);
    },
  };
};

/**
 * Postgres-backed repositories, with teammate/connection queries served from
 * an in-memory roster graph (roster data only changes when the seed runs).
 */
function createProductionRepositories(): {
  repositories: Repositories;
  warmUp: () => Promise<void>;
} {
  const pg = createPgRepositories(databasePool);
  const players = new RosterGraphPlayersRepository(pg.players, pg.players);
  return {
    repositories: { ...pg, players },
    warmUp: () => players.warm(),
  };
}
