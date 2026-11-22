import type { SoloLeaderboardEntry, StatsResponse } from "@repo/types";
import { INTERNAL_TOKEN_HEADER, type FetchLike } from "./publicApiClient";

export const LOBBY_WINDOW_QUERY = "windowDays=7&tz=America%2FNew_York";

export interface LobbyData {
  stats: StatsResponse | null;
  soloLeaderboard: SoloLeaderboardEntry[] | null;
  seasons: number[] | null;
}

export const EMPTY_LOBBY_DATA: LobbyData = {
  stats: null,
  soloLeaderboard: null,
  seasons: null,
};

export interface LobbyDataLoaderDependencies {
  baseUrl: string;
  internalToken?: string;
  leaderboardRevalidateSeconds: number;
  seasonsRevalidateSeconds: number;
  timeoutMs: number;
  fetch: FetchLike;
}

export function createLobbyDataLoader({
  baseUrl,
  internalToken,
  leaderboardRevalidateSeconds,
  seasonsRevalidateSeconds,
  timeoutMs,
  fetch,
}: LobbyDataLoaderDependencies): () => Promise<LobbyData> {
  const origin = baseUrl.replace(/\/+$/, "");
  const headers: Record<string, string> = { accept: "application/json" };
  if (internalToken) headers[INTERNAL_TOKEN_HEADER] = internalToken;

  const request = async <T>(
    path: string,
    revalidate: number,
    isValid: (body: unknown) => body is T,
  ): Promise<T | null> => {
    try {
      const response = await fetch(`${origin}${path}`, {
        headers,
        signal: AbortSignal.timeout(timeoutMs),
        next: { revalidate },
      });
      if (!response.ok) return null;
      const body: unknown = await response.json();
      return isValid(body) ? body : null;
    } catch (error) {
      console.error(`Lobby data request ${path} failed:`, error);
      return null;
    }
  };

  const isObject = (body: unknown): body is StatsResponse =>
    typeof body === "object" && body !== null && !Array.isArray(body);
  const isLeaderboard = (body: unknown): body is SoloLeaderboardEntry[] =>
    Array.isArray(body);
  const isSeasons = (body: unknown): body is number[] =>
    Array.isArray(body) && body.every((year) => typeof year === "number");

  return async () => {
    const [stats, soloLeaderboard, seasons] = await Promise.all([
      request(
        `/api/stats?${LOBBY_WINDOW_QUERY}`,
        leaderboardRevalidateSeconds,
        isObject,
      ),
      request(
        `/api/solo/leaderboard?${LOBBY_WINDOW_QUERY}`,
        leaderboardRevalidateSeconds,
        isLeaderboard,
      ),
      request("/api/seasons", seasonsRevalidateSeconds, isSeasons),
    ]);
    return { stats, soloLeaderboard, seasons };
  };
}
