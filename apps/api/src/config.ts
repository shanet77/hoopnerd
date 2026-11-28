import { parseInternalToken, parseRateLimitMax } from "./middleware/rateLimit";
import type { VersionInfo } from "./routes/api";
import { buildAllowedOrigins, resolveBuildId } from "./serverUtils";

export interface AppConfig {
  port: number;
  production: boolean;
  allowedOrigins: string[];
  buildId: string;
  versionInfo: VersionInfo;
  rateLimitMax: number;
  internalApiToken?: string;
  enableCpuMode: boolean;
  turnTimeoutMs?: number;
  lobbyTtlMs?: number;
  disconnectGraceMs?: number;
  soloIdleTtlMs?: number;
  dailyPuzzleTimeZone?: string;
  dailyPuzzleMaxMoves?: number;
}

type Env = Record<string, string | undefined>;

const DEFAULT_PORT = 3001;

const positiveNumber = (raw: string | undefined): number | undefined =>
  Number(raw) || undefined;

export const loadConfig = (env: Env): AppConfig => ({
  port: positiveNumber(env.PORT) ?? DEFAULT_PORT,
  production: env.NODE_ENV === "production",
  allowedOrigins: buildAllowedOrigins(env.NODE_ENV, env.CORS_ORIGIN),
  buildId: resolveBuildId(env.GIT_SHA),
  versionInfo: {
    version: env.APP_VERSION || null,
    sha: env.GIT_SHA || null,
    builtAt: env.BUILD_TIME || null,
  },
  rateLimitMax: parseRateLimitMax(env.RATE_LIMIT_MAX),
  internalApiToken: parseInternalToken(env.INTERNAL_API_TOKEN),
  enableCpuMode: env.ENABLE_CPU_MODE !== "false",
  turnTimeoutMs: positiveNumber(env.TURN_TIMEOUT_MS),
  lobbyTtlMs: positiveNumber(env.ROOM_IDLE_TTL_MS),
  disconnectGraceMs: positiveNumber(env.DISCONNECT_GRACE_MS),
  soloIdleTtlMs: positiveNumber(env.SOLO_RUN_IDLE_TTL_MS),
  dailyPuzzleTimeZone: env.DAILY_PUZZLE_TIMEZONE || undefined,
  dailyPuzzleMaxMoves: env.DAILY_PUZZLE_MAX_MOVES
    ? Number(env.DAILY_PUZZLE_MAX_MOVES)
    : undefined,
});
