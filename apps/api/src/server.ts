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
import { buildCorsConfig, buildPublicCorsConfig, DisallowedOriginError, isPublicApiPath } from "./serverUtils";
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
import { createRateLimiter } from "./middleware/rateLimit";
import { type AppConfig, loadConfig } from "./config";

type CreateServerDependencies = {
  config?: AppConfig;
  repositories?: Repositories;
  openApiSpec?: string;
};

const DEFAULT_OPENAPI_SPEC_FILE = path.resolve(__dirname, "../openapi.yaml");

export const createServer = (
  dependencies: CreateServerDependencies = {},
): {
  app: Express;
  server: HttpServer;
  matchEngine: MatchEngine;
  soloEngine: SoloEngine;
  warmUp: () => Promise<void>;
} => {
  const config = dependencies.config ?? loadConfig({});
  const app = express();
  const server = new HttpServer(app);
  const { repositories, warmUp } = dependencies.repositories
    ? { repositories: dependencies.repositories, warmUp: async () => {} }
    : createProductionRepositories();
  const { players, stats, gameStates, solo } = repositories;
  const dataset = new PublicDatasetService({
    dataset: repositories.dataset,
    buildId: config.buildId,
  });

  const { allowedOrigins } = config;

  app.disable("x-powered-by");
  if (config.production) {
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
      limit: config.rateLimitMax,
      internalToken: config.internalApiToken,
    }),
  );
  const resolveFranchise = createFranchiseResolver();
  const search = new PublicSearchService({ source: players, resolveFranchise });
  app.use(
    createApiRouter({
      players,
      stats,
      solo,
      search,
      versionInfo: config.versionInfo,
    }),
  );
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

  const { enableCpuMode } = config;
  const matchEngine = new MatchEngine({
    players,
    stats,
    gameStates,
    sink: new SocketMatchEventSink(io),
    cpuEngine: enableCpuMode ? new CpuEngine({ players }) : undefined,
    turnTimeoutMs: config.turnTimeoutMs,
    lobbyTtlMs: config.lobbyTtlMs,
    disconnectGraceMs: config.disconnectGraceMs,
  });

  const soloEngine = new SoloEngine({
    players,
    gameStates,
    solo,
    solver,
    idleTtlMs: config.soloIdleTtlMs,
    dailyPuzzleOptions: {
      timeZone: config.dailyPuzzleTimeZone,
      maxMoves: config.dailyPuzzleMaxMoves,
    },
  });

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
