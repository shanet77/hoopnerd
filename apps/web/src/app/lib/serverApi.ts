import { createLobbyDataLoader } from "./lobbyData";
import { createPublicApiClient, type FetchLike } from "./publicApiClient";

export const DATA_REVALIDATE_SECONDS = 86_400;
export const LOBBY_LEADERBOARD_REVALIDATE_SECONDS = 60;
const LOBBY_REQUEST_TIMEOUT_MS = 5_000;

const baseUrl =
  process.env.API_INTERNAL_URL ||
  process.env.NEXT_PUBLIC_API_HOST ||
  "http://localhost:3001";
const internalToken = process.env.INTERNAL_API_TOKEN;
const serverFetch: FetchLike = (url, init) => fetch(url, init);

export const serverApi = createPublicApiClient({
  baseUrl,
  internalToken,
  revalidateSeconds: DATA_REVALIDATE_SECONDS,
  fetch: serverFetch,
});

export const loadLobbyData = createLobbyDataLoader({
  baseUrl,
  internalToken,
  leaderboardRevalidateSeconds: LOBBY_LEADERBOARD_REVALIDATE_SECONDS,
  seasonsRevalidateSeconds: DATA_REVALIDATE_SECONDS,
  timeoutMs: LOBBY_REQUEST_TIMEOUT_MS,
  fetch: serverFetch,
});
