import { describe, expect, it, vi } from "vitest";
import {
  INTERNAL_TOKEN_HEADER,
  PublicApiError,
  createPublicApiClient,
  type FetchLike,
} from "./publicApiClient";

const player = { id: 1, slug: "lebron-james", name: "LeBron James", position: "F" };

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const build = (fetch: FetchLike, internalToken?: string) =>
  createPublicApiClient({
    baseUrl: "http://api:3001/",
    internalToken,
    revalidateSeconds: 600,
    fetch,
  });

describe("createPublicApiClient", () => {
  it("unwraps data and sends the internal token and revalidate hint", async () => {
    const fetch = vi.fn<FetchLike>().mockResolvedValue(
      jsonResponse(200, { data: { ...player, rosters: [] } }),
    );

    const detail = await build(fetch, "secret").getPlayer("lebron-james");

    expect(detail).toEqual({ ...player, rosters: [] });
    expect(fetch).toHaveBeenCalledWith(
      "http://api:3001/api/v1/players/lebron-james",
      {
        headers: { accept: "application/json", [INTERNAL_TOKEN_HEADER]: "secret" },
        next: { revalidate: 600 },
      },
    );
  });

  it("omits the token header when no token is configured", async () => {
    const fetch = vi.fn<FetchLike>().mockResolvedValue(
      jsonResponse(200, { data: { player, teammates: [] } }),
    );

    await build(fetch).getTeammates("lebron-james");

    expect(fetch).toHaveBeenCalledWith(
      "http://api:3001/api/v1/players/lebron-james/teammates",
      expect.objectContaining({ headers: { accept: "application/json" } }),
    );
  });

  it("encodes the slug into the path", async () => {
    const fetch = vi.fn<FetchLike>().mockResolvedValue(jsonResponse(404, {}));

    await build(fetch).getPlayer("a/b");

    expect(fetch.mock.calls[0][0]).toBe("http://api:3001/api/v1/players/a%2Fb");
  });

  it("returns null for a missing player", async () => {
    const fetch = vi.fn<FetchLike>().mockResolvedValue(jsonResponse(404, {}));

    await expect(build(fetch).getPlayer("nobody")).resolves.toBeNull();
    await expect(build(fetch).getTeammates("nobody")).resolves.toBeNull();
  });

  it("throws on other failures", async () => {
    const fetch = vi.fn<FetchLike>().mockResolvedValue(jsonResponse(429, {}));

    await expect(build(fetch).getPlayer("lebron-james")).rejects.toEqual(
      new PublicApiError("/players/lebron-james", 429),
    );
  });

  it("lists every player", async () => {
    const fetch = vi.fn<FetchLike>().mockResolvedValue(
      jsonResponse(200, { data: [player] }),
    );

    await expect(build(fetch).listPlayers()).resolves.toEqual([player]);
    expect(fetch.mock.calls[0][0]).toBe("http://api:3001/api/v1/players");
  });
});
