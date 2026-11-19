import type {
  PublicPlayer,
  PublicPlayerDetail,
  PublicTeammates,
} from "@repo/types";

export const INTERNAL_TOKEN_HEADER = "x-internal-token";

type FetchInit = RequestInit & { next?: { revalidate?: number } };

export type FetchLike = (url: string, init?: FetchInit) => Promise<Response>;

export interface PublicApiClientDependencies {
  baseUrl: string;
  internalToken?: string;
  revalidateSeconds: number;
  fetch: FetchLike;
}

export interface PublicApiClient {
  getPlayer(slug: string): Promise<PublicPlayerDetail | null>;
  getTeammates(slug: string): Promise<PublicTeammates | null>;
  listPlayers(): Promise<PublicPlayer[]>;
}

export class PublicApiError extends Error {
  constructor(
    readonly path: string,
    readonly status: number,
  ) {
    super(`Public API request ${path} failed with status ${status}`);
    this.name = "PublicApiError";
  }
}

export function createPublicApiClient({
  baseUrl,
  internalToken,
  revalidateSeconds,
  fetch,
}: PublicApiClientDependencies): PublicApiClient {
  const origin = baseUrl.replace(/\/+$/, "");
  const headers: Record<string, string> = { accept: "application/json" };
  if (internalToken) headers[INTERNAL_TOKEN_HEADER] = internalToken;

  const request = async <T>(path: string): Promise<T | null> => {
    const response = await fetch(`${origin}/api/v1${path}`, {
      headers,
      next: { revalidate: revalidateSeconds },
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new PublicApiError(path, response.status);
    const body = (await response.json()) as { data: T };
    return body.data;
  };

  const playerPath = (slug: string) => `/players/${encodeURIComponent(slug)}`;

  return {
    getPlayer: (slug) => request<PublicPlayerDetail>(playerPath(slug)),
    getTeammates: (slug) =>
      request<PublicTeammates>(`${playerPath(slug)}/teammates`),
    listPlayers: async () => (await request<PublicPlayer[]>("/players")) ?? [],
  };
}
