import { beforeEach, describe, expect, it } from "vitest";
import {
  getStoredDailyResult,
  getTodayPuzzleDate,
  getTodaysDailyResult,
  setStoredDailyResult,
} from "./userIdentity";

describe("daily result storage", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("computes the puzzle date in Eastern time", () => {
    expect(getTodayPuzzleDate(new Date("2026-11-08T03:00:00Z"))).toBe(
      "2026-11-07",
    );
    expect(getTodayPuzzleDate(new Date("2026-11-08T06:00:00Z"))).toBe(
      "2026-11-08",
    );
  });

  it("returns today's result and ignores stale ones", () => {
    const now = new Date("2026-11-07T18:00:00Z");
    setStoredDailyResult({
      puzzleDate: "2026-11-07",
      solved: true,
      movesUsed: 4,
    });
    expect(getTodaysDailyResult(now)).toEqual({
      puzzleDate: "2026-11-07",
      solved: true,
      movesUsed: 4,
    });
    expect(getTodaysDailyResult(new Date("2026-11-08T18:00:00Z"))).toBeNull();
  });

  it("keeps the puzzle's move limit with the result", () => {
    setStoredDailyResult({
      puzzleDate: "2026-11-07",
      solved: false,
      movesUsed: 5,
      maxMoves: 5,
    });
    expect(getStoredDailyResult()).toEqual({
      puzzleDate: "2026-11-07",
      solved: false,
      movesUsed: 5,
      maxMoves: 5,
    });
  });

  it("rejects malformed stored data", () => {
    localStorage.setItem("hoopnerd_daily_result", "{\"puzzleDate\":1}");
    expect(getStoredDailyResult()).toBeNull();
    localStorage.setItem(
      "hoopnerd_daily_result",
      "{\"puzzleDate\":\"2026-11-07\",\"solved\":true,\"movesUsed\":3,\"maxMoves\":\"5\"}",
    );
    expect(getStoredDailyResult()).toBeNull();
    localStorage.setItem("hoopnerd_daily_result", "not json");
    expect(getStoredDailyResult()).toBeNull();
  });
});
