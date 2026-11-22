import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { PlayerSearchResult } from "@repo/types";
import {
  buildSearchUrl,
  excludeUsedPlayers,
  usePlayerSearch,
} from "./usePlayerSearch";

const player = (id: number): PlayerSearchResult => ({
  id,
  name: `Player ${id}`,
  position: "SG",
  firstSeasonYear: 1990,
  lastSeasonYear: 1995,
});

describe("excludeUsedPlayers", () => {
  it("filters out already-used players", () => {
    const filtered = excludeUsedPlayers([player(1), player(2), player(3)], [1, 3]);
    expect(filtered.map((p) => p.id)).toEqual([2]);
  });

  it("caps the visible results at twenty", () => {
    const results = Array.from({ length: 30 }, (_, index) => player(index));
    expect(excludeUsedPlayers(results, [])).toHaveLength(20);
  });
});

describe("buildSearchUrl", () => {
  it("sends the season window to the server", () => {
    const url = new URL(
      buildSearchUrl("http://api", "le bron", {
        usedPlayerIds: [],
        seasonYearMin: 1998,
        seasonYearMax: 2005,
      }),
    );
    expect(url.pathname).toBe("/api/players/search");
    expect(url.searchParams.get("q")).toBe("le bron");
    expect(url.searchParams.get("seasonMin")).toBe("1998");
    expect(url.searchParams.get("seasonMax")).toBe("2005");
  });

  it("omits the season window when it is incomplete", () => {
    const url = new URL(
      buildSearchUrl("http://api", "le", {
        usedPlayerIds: [],
        seasonYearMin: 1998,
      }),
    );
    expect(url.searchParams.has("seasonMin")).toBe(false);
    expect(url.searchParams.has("seasonMax")).toBe(false);
  });

  it("over-fetches by the used players so filtering keeps twenty visible", () => {
    const url = (usedPlayerIds: number[]) =>
      new URL(buildSearchUrl("http://api", "le", { usedPlayerIds }));
    expect(url([]).searchParams.get("limit")).toBe("20");
    expect(url([1, 2, 3]).searchParams.get("limit")).toBe("23");
    expect(
      url(Array.from({ length: 40 }, (_, i) => i)).searchParams.get("limit"),
    ).toBe("50");
  });
});

describe("usePlayerSearch", () => {
  const jsonResponse = (players: PlayerSearchResult[]) =>
    ({ json: async () => players }) as Response;

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("ignores a slower response for an outdated query", async () => {
    vi.useFakeTimers();
    const pending: Array<{
      url: string;
      signal: AbortSignal;
      resolve: (response: Response) => void;
    }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (url: string, init: RequestInit) =>
          new Promise<Response>((resolve, reject) => {
            init.signal!.addEventListener("abort", () =>
              reject(new DOMException("Aborted", "AbortError")),
            );
            pending.push({ url, signal: init.signal!, resolve });
          }),
      ),
    );

    const { result } = renderHook(() =>
      usePlayerSearch("http://api", { usedPlayerIds: [] }),
    );

    act(() => result.current.handleSearchChange("le"));
    await act(async () => vi.advanceTimersByTime(150));
    act(() => result.current.handleSearchChange("leb"));
    await act(async () => vi.advanceTimersByTime(150));

    expect(pending).toHaveLength(2);
    expect(pending[0].signal.aborted).toBe(true);

    await act(async () => pending[1].resolve(jsonResponse([player(2)])));
    await act(async () => pending[0].resolve(jsonResponse([player(1)])));

    expect(result.current.searchResults.map((p) => p.id)).toEqual([2]);
  });

  it("aborts the in-flight request when the search is cleared", async () => {
    vi.useFakeTimers();
    const signals: AbortSignal[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init: RequestInit) => {
        signals.push(init.signal!);
        return new Promise<Response>(() => {});
      }),
    );

    const { result } = renderHook(() =>
      usePlayerSearch("http://api", { usedPlayerIds: [] }),
    );

    act(() => result.current.handleSearchChange("le"));
    await act(async () => vi.advanceTimersByTime(150));
    act(() => result.current.clearSearch());

    expect(signals[0].aborted).toBe(true);
  });
});
