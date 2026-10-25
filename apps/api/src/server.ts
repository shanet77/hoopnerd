import express, { type Express } from "express";
import cors from "cors";
import { Server as HttpServer } from "http";
import databasePool, { createPgRepositories } from "@repo/database";
import type { Repositories } from "@repo/database";
import { CpuEngine } from "./services/CpuEngine";
import { buildAllowedOrigins, buildCorsConfig, buildPublicCorsConfig, isPublicApiPath } from "./serverUtils";
import { MatchEngine } from "./services/MatchEngine";
import { SoloEngine } from "./services/SoloEngine";
import { SocketMatchEventSink } from "./socket/MatchSocketAdapter";
import { createSocketIOServer, setupSocketIO } from "./socket";
import { createApiRouter } from "./routes/api";
import { createPublicApiRouter } from "./routes/publicApi";
import { createRateLimiter, parseRateLimitMax } from "./middleware/rateLimit";

type CreateServerDependencies = {
  repositories?: Repositories;
};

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
} => {
  const app = express();
  const server = new HttpServer(app);
  const repositories =
    dependencies.repositories ?? createPgRepositories(databasePool);
  const { players, stats, gameStates, solo } = repositories;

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
    createRateLimiter({ limit: parseRateLimitMax(process.env.RATE_LIMIT_MAX) }),
  );
  app.use(createApiRouter({ players, stats, solo }));
  app.use("/api/v1", createPublicApiRouter({ players }));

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

  const soloEngine = new SoloEngine({ players, gameStates, solo });

  setupSocketIO(io, matchEngine, enableCpuMode, soloEngine);

  return { app, server, matchEngine, soloEngine };
};
