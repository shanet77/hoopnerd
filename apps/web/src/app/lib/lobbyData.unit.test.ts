import { describe, expect, it, vi } from "vitest";
import { createLobbyDataLoader } from "./lobbyData";
import { INTERNAL_TOKEN_HEADER, type FetchLike } from "./publicApiClient";

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const stats = {
  windowDays: 7,
  timezone: "America/New_York",
  updatedAt: "2026-01-01T00:00:00.000Z",
  players: [],
  teams: [],
  seasons: [],
  longestStreak: 4,
};

const build = (fetch: FetchLike, internalToken?: string) =>
  createLobbyDataLoader({
    baseUrl: "http://api:3001/",
    internalToken,
    leaderboardRevalidateSeconds: 60,
    seasonsRevalidateSeconds: 86400,
    timeoutMs: 5000,
    fetch,
  });

const routeFetch = (routes: Record<string, () => Promise<Response>>) =>
  vi.fn<FetchLike>((url) => {
    const path = new URL(url).pathname;
    return routes[path]();
  });

describe("createLobbyDataLoader", () => {
  it("loads stats, leaderboard and seasons with per-endpoint revalidation", async () => {
    const fetch = routeFetch({
      "/api/stats": async () => jsonResponse(200, stats),
      "/api/solo/leaderboard": async () => jsonResponse(200, []),
      "/api/seasons": async () => jsonResponse(200, [2026, 1950]),
    });

    const data = await build(fetch, "secret")();

    expect(data).toEqual({ stats, soloLeaderboard: [], seasons: [2026, 1950] });
    const calls = new Map(
      fetch.mock.calls.map(([url, init]) => [new URL(url).pathname, init]),
    );
    expect(calls.get("/api/stats")?.next).toEqual({ revalidate: 60 });
    expect(calls.get("/api/solo/leaderboard")?.next).toEqual({ revalidate: 60 });
    expect(calls.get("/api/seasons")?.next).toEqual({ revalidate: 86400 });
    const statsHeaders = calls.get("/api/stats")!.headers as Record<
      string,
      string
    >;
    expect(statsHeaders[INTERNAL_TOKEN_HEADER]).toBe("secret");
    expect(fetch.mock.calls[0][0]).toMatch(/^http:\/\/api:3001\/api\//);
  });

  it("returns null for endpoints that fail so the browser can fetch them", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetch = routeFetch({
      "/api/stats": async () => jsonResponse(500, {}),
      "/api/solo/leaderboard": async () => {
        throw new Error("ECONNREFUSED");
      },
      "/api/seasons": async () => jsonResponse(200, { unexpected: true }),
    });

    const data = await build(fetch)();

    expect(data).toEqual({ stats: null, soloLeaderboard: null, seasons: null });
  });
});
