import { soloHref } from "./soloRoute";

export type ShareableResult =
  | {
      kind: "daily";
      puzzleDate: string;
      solved: boolean;
      movesUsed: number;
      maxMoves?: number;
    }
  | { kind: "puzzle"; solved: boolean; movesUsed: number; maxMoves: number }
  | { kind: "streak"; streak: number; isNewBest: boolean };

export type ShareOutcome = "shared" | "copied" | "cancelled" | "failed";

export interface ShareEnvironment {
  share?: (data: ShareData) => Promise<void>;
  writeClipboard?: (text: string) => Promise<void>;
  prefersNativeShare: boolean;
}

export function formatShareDate(puzzleDate: string): string {
  const date = new Date(`${puzzleDate}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return puzzleDate;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

const plural = (count: number, word: string) =>
  `${count} ${count === 1 ? word : `${word}s`}`;

export function describeOutcome(
  solved: boolean,
  movesUsed: number,
  maxMoves?: number,
): string {
  if (!solved) {
    return maxMoves === undefined
      ? "Didn't solve it"
      : `Didn't solve it in ${plural(maxMoves, "move")}`;
  }
  return maxMoves === undefined
    ? `Solved in ${plural(movesUsed, "move")}`
    : `Solved in ${movesUsed} of ${plural(maxMoves, "move")}`;
}

export function buildShareText(result: ShareableResult, siteUrl: string): string {
  switch (result.kind) {
    case "daily":
      return [
        `HoopNerd Daily · ${formatShareDate(result.puzzleDate)}`,
        describeOutcome(result.solved, result.movesUsed, result.maxMoves),
        `${siteUrl}${soloHref("daily")}`,
      ].join("\n");
    case "puzzle":
      return [
        "HoopNerd Puzzle",
        describeOutcome(result.solved, result.movesUsed, result.maxMoves),
        `${siteUrl}${soloHref("puzzle", result.maxMoves)}`,
      ].join("\n");
    case "streak":
      return [
        "HoopNerd Streak",
        `${plural(result.streak, "teammate")} in a row${result.isNewBest ? " (new personal best)" : ""}`,
        `${siteUrl}${soloHref("streak")}`,
      ].join("\n");
  }
}

export async function shareText(
  text: string,
  env: ShareEnvironment,
): Promise<ShareOutcome> {
  if (env.prefersNativeShare && env.share) {
    try {
      await env.share({ text });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return "cancelled";
      }
    }
  }
  if (!env.writeClipboard) return "failed";
  try {
    await env.writeClipboard(text);
    return "copied";
  } catch {
    return "failed";
  }
}

export function browserShareEnvironment(): ShareEnvironment {
  if (typeof window === "undefined") {
    return { prefersNativeShare: false };
  }
  const nav = window.navigator;
  return {
    share: typeof nav.share === "function" ? (data) => nav.share(data) : undefined,
    writeClipboard: nav.clipboard
      ? (text) => nav.clipboard.writeText(text)
      : undefined,
    prefersNativeShare: window.matchMedia?.("(pointer: coarse)").matches ?? false,
  };
}

export interface EndedRunSummary {
  streak: number;
  solved?: boolean;
  endReason?: string;
  isNewBest: boolean;
}

export function toShareableResult({
  endInfo,
  isDaily,
  puzzle,
}: {
  endInfo: EndedRunSummary;
  isDaily: boolean;
  puzzle?: { maxMoves: number; puzzleDate?: string };
}): ShareableResult | null {
  const solved = endInfo.solved ?? endInfo.endReason === "solved";
  if (isDaily) {
    if (!puzzle?.puzzleDate) return null;
    return {
      kind: "daily",
      puzzleDate: puzzle.puzzleDate,
      solved,
      movesUsed: endInfo.streak,
      maxMoves: puzzle.maxMoves,
    };
  }
  if (puzzle) {
    return {
      kind: "puzzle",
      solved,
      movesUsed: endInfo.streak,
      maxMoves: puzzle.maxMoves,
    };
  }
  if (endInfo.streak === 0) return null;
  return { kind: "streak", streak: endInfo.streak, isNewBest: endInfo.isNewBest };
}
