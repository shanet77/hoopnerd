import { describe, expect, it, vi } from "vitest";
import {
  buildShareText,
  describeOutcome,
  formatShareDate,
  shareText,
  toShareableResult,
} from "./shareResult";

const SITE = "https://example.com";

describe("formatShareDate", () => {
  it("formats a puzzle date without shifting the day", () => {
    expect(formatShareDate("2026-11-18")).toBe("Nov 18, 2026");
  });

  it("returns unparseable input unchanged", () => {
    expect(formatShareDate("not-a-date")).toBe("not-a-date");
  });
});

describe("describeOutcome", () => {
  it("compares moves used against the limit", () => {
    expect(describeOutcome(true, 3, 5)).toBe("Solved in 3 of 5 moves");
  });

  it("reports a miss against the limit", () => {
    expect(describeOutcome(false, 5, 5)).toBe("Didn't solve it in 5 moves");
  });

  it("falls back to a plain count when the limit is unknown", () => {
    expect(describeOutcome(true, 1)).toBe("Solved in 1 move");
    expect(describeOutcome(false, 4)).toBe("Didn't solve it");
  });
});

describe("buildShareText", () => {
  it("builds a spoiler-free daily result", () => {
    expect(
      buildShareText(
        {
          kind: "daily",
          puzzleDate: "2026-11-18",
          solved: true,
          movesUsed: 3,
          maxMoves: 5,
        },
        SITE,
      ),
    ).toBe(
      "HoopNerd Daily · Nov 18, 2026\nSolved in 3 of 5 moves\nhttps://example.com/solo?mode=daily",
    );
  });

  it("reports a failed daily", () => {
    const text = buildShareText(
      {
        kind: "daily",
        puzzleDate: "2026-11-18",
        solved: false,
        movesUsed: 5,
        maxMoves: 5,
      },
      SITE,
    );

    expect(text.split("\n")[1]).toBe("Didn't solve it in 5 moves");
  });

  it("spells out moves when the daily move limit is unknown", () => {
    const text = buildShareText(
      { kind: "daily", puzzleDate: "2026-11-18", solved: true, movesUsed: 1 },
      SITE,
    );

    expect(text.split("\n")[1]).toBe("Solved in 1 move");
  });

  it("links puzzle results back to the same difficulty", () => {
    const text = buildShareText(
      { kind: "puzzle", solved: true, movesUsed: 2, maxMoves: 3 },
      SITE,
    );

    expect(text).toBe(
      "HoopNerd Puzzle\nSolved in 2 of 3 moves\nhttps://example.com/solo?mode=puzzle&moves=3",
    );
  });

  it("calls out a new personal best streak", () => {
    expect(
      buildShareText({ kind: "streak", streak: 1, isNewBest: false }, SITE),
    ).toContain("\n1 teammate in a row\n");

    expect(
      buildShareText({ kind: "streak", streak: 12, isNewBest: true }, SITE),
    ).toBe(
      "HoopNerd Streak\n12 teammates in a row (new personal best)\nhttps://example.com/solo?mode=streak",
    );
  });
});

describe("toShareableResult", () => {
  const ended = { streak: 3, solved: true, isNewBest: false };

  it("maps a finished daily run", () => {
    expect(
      toShareableResult({
        endInfo: ended,
        isDaily: true,
        puzzle: { maxMoves: 5, puzzleDate: "2026-11-18" },
      }),
    ).toEqual({
      kind: "daily",
      puzzleDate: "2026-11-18",
      solved: true,
      movesUsed: 3,
      maxMoves: 5,
    });
  });

  it("skips a daily run without a puzzle date", () => {
    expect(
      toShareableResult({
        endInfo: ended,
        isDaily: true,
        puzzle: { maxMoves: 5 },
      }),
    ).toBeNull();
  });

  it("treats a solved end reason as solved", () => {
    expect(
      toShareableResult({
        endInfo: { streak: 2, endReason: "solved", isNewBest: false },
        isDaily: false,
        puzzle: { maxMoves: 3 },
      }),
    ).toMatchObject({ kind: "puzzle", solved: true });
  });

  it("maps a streak run", () => {
    expect(
      toShareableResult({
        endInfo: { streak: 7, isNewBest: true },
        isDaily: false,
      }),
    ).toEqual({ kind: "streak", streak: 7, isNewBest: true });
  });

  it("skips an empty streak", () => {
    expect(
      toShareableResult({
        endInfo: { streak: 0, isNewBest: false },
        isDaily: false,
      }),
    ).toBeNull();
  });
});

describe("shareText", () => {
  it("uses the native share sheet when preferred", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const writeClipboard = vi.fn();

    await expect(
      shareText("hi", { share, writeClipboard, prefersNativeShare: true }),
    ).resolves.toBe("shared");
    expect(share).toHaveBeenCalledWith({ text: "hi" });
    expect(writeClipboard).not.toHaveBeenCalled();
  });

  it("reports a dismissed share sheet as cancelled", async () => {
    const share = vi
      .fn()
      .mockRejectedValue(new DOMException("dismissed", "AbortError"));
    const writeClipboard = vi.fn();

    await expect(
      shareText("hi", { share, writeClipboard, prefersNativeShare: true }),
    ).resolves.toBe("cancelled");
    expect(writeClipboard).not.toHaveBeenCalled();
  });

  it("falls back to the clipboard when native share fails", async () => {
    const share = vi.fn().mockRejectedValue(new Error("blocked"));
    const writeClipboard = vi.fn().mockResolvedValue(undefined);

    await expect(
      shareText("hi", { share, writeClipboard, prefersNativeShare: true }),
    ).resolves.toBe("copied");
    expect(writeClipboard).toHaveBeenCalledWith("hi");
  });

  it("copies on desktop even when native share exists", async () => {
    const share = vi.fn();
    const writeClipboard = vi.fn().mockResolvedValue(undefined);

    await expect(
      shareText("hi", { share, writeClipboard, prefersNativeShare: false }),
    ).resolves.toBe("copied");
    expect(share).not.toHaveBeenCalled();
  });

  it("fails when no share method is available", async () => {
    await expect(
      shareText("hi", { prefersNativeShare: false }),
    ).resolves.toBe("failed");
  });

  it("fails when the clipboard rejects", async () => {
    const writeClipboard = vi.fn().mockRejectedValue(new Error("denied"));

    await expect(
      shareText("hi", { writeClipboard, prefersNativeShare: false }),
    ).resolves.toBe("failed");
  });
});
