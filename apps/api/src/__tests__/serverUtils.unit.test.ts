import { describe, expect, it } from "vitest";
import {
  buildAllowedOrigins,
  buildPublicCorsConfig,
  createGameRoom,
  hasPlayerBeenUsed,
  isOriginAllowed,
  isPublicApiPath,
  parseAllowedOrigins,
  parseTimezone,
  parseWindowDays,
  resolveBuildId,
} from "../serverUtils";

describe("serverUtils", () => {
  it("parses and trims allowed origins", () => {
    expect(
      parseAllowedOrigins(" https://a.com,https://b.com ,, https://c.com ")
    ).toEqual(["https://a.com", "https://b.com", "https://c.com"]);
  });

  it("builds wildcard origins for non-production", () => {
    expect(buildAllowedOrigins("development", undefined)).toEqual(["*"]);
  });

  it("builds configured origins in production", () => {
    expect(
      buildAllowedOrigins("production", "https://a.com,https://b.com")
    ).toEqual(["https://a.com", "https://b.com"]);
  });

  it("allows missing origin and wildcard", () => {
    expect(isOriginAllowed(["*"], undefined)).toBe(true);
    expect(isOriginAllowed(["*"], "https://x.com")).toBe(true);
  });

  it("restricts origin list when wildcard absent", () => {
    expect(isOriginAllowed(["https://a.com"], "https://a.com")).toBe(true);
    expect(isOriginAllowed(["https://a.com"], "https://b.com")).toBe(false);
  });

  it("identifies public API paths without matching /api/v10", () => {
    expect(isPublicApiPath("/api/v1")).toBe(true);
    expect(isPublicApiPath("/api/v1/players/search")).toBe(true);
    expect(isPublicApiPath("/api/v10")).toBe(false);
    expect(isPublicApiPath("/api/players/search")).toBe(false);
    expect(isPublicApiPath("/socket.io/")).toBe(false);
  });

  it("builds permissive read-only CORS for the public API", () => {
    expect(buildPublicCorsConfig()).toEqual({
      origin: "*",
      credentials: false,
      methods: ["GET", "HEAD", "OPTIONS"],
      exposedHeaders: ["ETag"],
    });
  });

  it("parses stats window days with bounds", () => {
    expect(parseWindowDays(undefined)).toBe(7);
    expect(parseWindowDays("not-a-number")).toBe(7);
    expect(parseWindowDays("0")).toBe(1);
    expect(parseWindowDays("999")).toBe(365);
    expect(parseWindowDays("14")).toBe(14);
  });

  it("parses timezone fallback and trims input", () => {
    expect(parseTimezone(undefined)).toBe("America/New_York");
    expect(parseTimezone("   ")).toBe("America/New_York");
    expect(parseTimezone(" America/Chicago ")).toBe("America/Chicago");
  });

  it("creates a fresh game room and tracks used players", () => {
    const room = createGameRoom("ROOM1", true);
    expect(room.roomId).toBe("ROOM1");
    expect(room.friendsOnly).toBe(true);
    expect(room.players).toHaveLength(0);
    expect(room.moves).toHaveLength(0);

    room.startingPlayer = { id: 1, name: "A", position: "G" };
    room.moves.push({ playerId: 2, playerName: "B", position: "F" });
    expect(hasPlayerBeenUsed(room, 1)).toBe(true);
    expect(hasPlayerBeenUsed(room, 2)).toBe(true);
    expect(hasPlayerBeenUsed(room, 3)).toBe(false);
  });
});

describe("resolveBuildId", () => {
  const fallback = () => "fallback";

  it("uses a short form of the git sha", () => {
    expect(
      resolveBuildId("f8fd0b2c9a1e4d7b8c6f5a3e2d1c0b9a8f7e6d5c", fallback),
    ).toBe("f8fd0b2c9a1e");
  });

  it("falls back when the sha is missing or unknown", () => {
    expect(resolveBuildId(undefined, fallback)).toBe("fallback");
    expect(resolveBuildId("", fallback)).toBe("fallback");
    expect(resolveBuildId("unknown", fallback)).toBe("fallback");
  });

  it("falls back when the sha could break the ETag", () => {
    expect(resolveBuildId('abc"def', fallback)).toBe("fallback");
  });
});
