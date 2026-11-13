import type { CorsOptions } from "cors";
import { GameRoomState } from "@repo/types";

export const DEFAULT_STATS_WINDOW_DAYS = 7;
export const DEFAULT_STATS_TIMEZONE = "America/New_York";
export const DEFAULT_ALLOWED_ORIGINS = [
  "https://hoopnerd.xyz",
  "https://www.hoopnerd.xyz",
];

export const parseAllowedOrigins = (raw: string | undefined): string[] => {
  if (!raw) return [];
  return raw
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
};

export const buildAllowedOrigins = (
  nodeEnv: string | undefined,
  corsOrigin: string | undefined
) => {
  if (nodeEnv !== "production") {
    return ["*"];
  }

  const configured = parseAllowedOrigins(corsOrigin);
  return configured.length > 0 ? configured : DEFAULT_ALLOWED_ORIGINS;
};

export const isOriginAllowed = (
  allowedOrigins: string[],
  origin: string | undefined
) => {
  if (!origin) return true;
  if (allowedOrigins.includes("*")) return true;
  return allowedOrigins.includes(origin);
};

export const PUBLIC_API_PREFIX = "/api/v1";

/**
 * True only for the public API prefix and its subpaths. Guards against
 * false positives such as "/api/v10".
 */
export const isPublicApiPath = (path: string): boolean =>
  path === PUBLIC_API_PREFIX || path.startsWith(`${PUBLIC_API_PREFIX}/`);

/**
 * CORS options for the public, read-only API. Any origin, no credentials,
 * read-only methods.
 */
export const buildPublicCorsConfig = (): CorsOptions => ({
  origin: "*",
  credentials: false,
  methods: ["GET", "HEAD", "OPTIONS"],
  exposedHeaders: ["ETag"],
});

/**
 * Raised by the legacy CORS middleware when a browser origin is not allowed.
 * Carries no response details so the error handler decides the status and body.
 */
export class DisallowedOriginError extends Error {
  constructor(origin: string) {
    super(`Origin not allowed: ${origin}`);
    this.name = "DisallowedOriginError";
  }
}

/**
 * Builds CORS options from the resolved allowed origins list.
 */
export const buildCorsConfig = (allowedOrigins: string[]): CorsOptions => ({
  origin: (origin, callback) => {
    if (isOriginAllowed(allowedOrigins, origin)) {
      callback(null, true);
      return;
    }
    callback(new DisallowedOriginError(origin ?? "null"));
  },
  methods: ["GET", "POST", "OPTIONS"],
});

export const parseWindowDays = (value: unknown): number => {
  const parsed =
    typeof value === "string" ? Number.parseInt(value, 10) : Number.NaN;
  if (!Number.isFinite(parsed)) return DEFAULT_STATS_WINDOW_DAYS;
  return Math.min(Math.max(parsed, 1), 365);
};

export const parseTimezone = (value: unknown): string => {
  if (typeof value !== "string" || value.trim() === "") {
    return DEFAULT_STATS_TIMEZONE;
  }
  return value.trim();
};

export const createGameRoom = (
  roomId: string,
  friendsOnly: boolean = false
): GameRoomState => ({
  roomId,
  players: [],
  moves: [],
  currentPlayerIndex: 0,
  gameStarted: false,
  gameCompleted: false,
  winner: null,
  startingPlayer: null,
  connections: [],
  lastConnectedPlayer: null,
  friendsOnly,
  statsRecorded: false,
});

export const hasPlayerBeenUsed = (room: GameRoomState, playerId: number) => {
  if (room.startingPlayer?.id === playerId) {
    return true;
  }
  return room.moves.some((move) => move.playerId === playerId);
};

const BUILD_ID_PATTERN = /^[0-9A-Za-z._-]{1,64}$/;

export function resolveBuildId(
  gitSha: string | undefined,
  fallback: () => string = () => Date.now().toString(36),
): string {
  return gitSha && gitSha !== "unknown" && BUILD_ID_PATTERN.test(gitSha)
    ? gitSha.slice(0, 12)
    : fallback();
}
