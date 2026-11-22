import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { Player } from "@repo/types";
import { filterSearchResults, usePlayerSearch } from "./usePlayerSearch";

const player = (id: number, seasons?: number[]): Player => ({
  id,
  name: `Player ${id}`,
  position: "SG",
  seasons,
});

describe("filterSearchResults", () => {
  it("filters out already-used players", () => {
    const results = [player(1), player(2), player(3)];
    const filtered = filterSearchResults(results, {
      usedPlayerIds: [1, 3],
    });
    expect(filtered.map((p) => p.id)).toEqual([2]);
  });

  it("filters out players without a season inside the window", () => {
    const results = [player(1, [1990, 1995]), player(2, [2000]), player(3, [])];
    const filtered = filterSearchResults(results, {
      usedPlayerIds: [],
      seasonYearMin: 1998,
      seasonYearMax: 2005,
    });
    expect(filtered.map((p) => p.id)).toEqual([2, 3]);
  });

  it("keeps players without season data as server fallback", () => {
    const results = [{ id: 1, name: "No Data", position: "C" }];
    const filtered = filterSearchResults(results, {
      usedPlayerIds: [],
      seasonYearMin: 1998,
      seasonYearMax: 2005,
    });
    expect(filtered).toHaveLength(1);
  });

  it("keeps everything when no window is set", () => {
    const results = [player(1, [1990]), player(2)];
    const filtered = filterSearchResults(results, { usedPlayerIds: [] });
    expect(filtered).toHaveLength(2);
  });
});

describe("usePlayerSearch", () => {
  const jsonResponse = (players: Player[]) =>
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
