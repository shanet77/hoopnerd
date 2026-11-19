import { describe, expect, it, vi } from "vitest";
import {
  buildShareText,
  formatShareDate,
  moveGrid,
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

describe("moveGrid", () => {
  it("ends a solved chain on the target and pads unused moves", () => {
    expect(moveGrid(true, 3, 5)).toBe("🏀🏀🎯⬜⬜");
  });

  it("marks an unsolved chain with a miss", () => {
    expect(moveGrid(false, 5, 5)).toBe("🏀🏀🏀🏀🏀❌");
  });

  it("omits padding when the move limit is unknown", () => {
    expect(moveGrid(true, 2)).toBe("🏀🎯");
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
      "HoopNerd Daily · Nov 18, 2026\n🏀🏀🎯⬜⬜ 3/5\nhttps://example.com/solo?mode=daily",
    );
  });

  it("scores a failed daily as X", () => {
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

    expect(text.split("\n")[1]).toBe("🏀🏀🏀🏀🏀❌ X/5");
  });

  it("spells out moves when the daily move limit is unknown", () => {
    const text = buildShareText(
      { kind: "daily", puzzleDate: "2026-11-18", solved: true, movesUsed: 1 },
      SITE,
    );

    expect(text.split("\n")[1]).toBe("🎯 1 move");
  });

  it("links puzzle results back to the same difficulty", () => {
    const text = buildShareText(
      { kind: "puzzle", solved: true, movesUsed: 2, maxMoves: 3 },
      SITE,
    );

    expect(text).toBe(
      "HoopNerd Puzzle · 3 moves\n🏀🎯⬜ 2/3\nhttps://example.com/solo?mode=puzzle&moves=3",
    );
  });

  it("calls out a new personal best streak", () => {
    expect(
      buildShareText({ kind: "streak", streak: 12, isNewBest: true }, SITE),
    ).toBe(
      "HoopNerd Streak\n🔥 12 teammates in a row · new PB!\nhttps://example.com/solo?mode=streak",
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
