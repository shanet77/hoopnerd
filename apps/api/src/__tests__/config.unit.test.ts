import { describe, expect, it } from "vitest";
import { loadConfig } from "../config";
import { RATE_LIMIT_MAX } from "../middleware/rateLimit";

describe("loadConfig", () => {
  it("leaves engine settings unset so engines apply their defaults", () => {
    const config = loadConfig({});

    expect(config).toMatchObject({
      port: 3001,
      production: false,
      allowedOrigins: ["*"],
      rateLimitMax: RATE_LIMIT_MAX,
      enableCpuMode: true,
      versionInfo: { version: null, sha: null, builtAt: null },
    });
    expect(config.turnTimeoutMs).toBeUndefined();
    expect(config.lobbyTtlMs).toBeUndefined();
    expect(config.disconnectGraceMs).toBeUndefined();
    expect(config.soloIdleTtlMs).toBeUndefined();
    expect(config.dailyPuzzleTimeZone).toBeUndefined();
    expect(config.dailyPuzzleMaxMoves).toBeUndefined();
    expect(config.internalApiToken).toBeUndefined();
  });

  it("parses every supported variable", () => {
    const config = loadConfig({
      PORT: "4000",
      NODE_ENV: "production",
      CORS_ORIGIN: "https://a.example, https://b.example",
      APP_VERSION: "1.2.3",
      GIT_SHA: "abcdef1234567",
      BUILD_TIME: "2026-11-28T00:00:00Z",
      RATE_LIMIT_MAX: "5",
      INTERNAL_API_TOKEN: " secret ",
      ENABLE_CPU_MODE: "false",
      TURN_TIMEOUT_MS: "1000",
      ROOM_IDLE_TTL_MS: "2000",
      DISCONNECT_GRACE_MS: "3000",
      SOLO_RUN_IDLE_TTL_MS: "4000",
      DAILY_PUZZLE_TIMEZONE: "UTC",
      DAILY_PUZZLE_MAX_MOVES: "6",
    });

    expect(config).toMatchObject({
      port: 4000,
      production: true,
      allowedOrigins: ["https://a.example", "https://b.example"],
      versionInfo: {
        version: "1.2.3",
        sha: "abcdef1234567",
        builtAt: "2026-11-28T00:00:00Z",
      },
      rateLimitMax: 5,
      internalApiToken: "secret",
      enableCpuMode: false,
      turnTimeoutMs: 1000,
      lobbyTtlMs: 2000,
      disconnectGraceMs: 3000,
      soloIdleTtlMs: 4000,
      dailyPuzzleTimeZone: "UTC",
      dailyPuzzleMaxMoves: 6,
    });
  });

  it("ignores non-numeric durations", () => {
    expect(loadConfig({ TURN_TIMEOUT_MS: "soon" }).turnTimeoutMs).toBeUndefined();
  });
});
