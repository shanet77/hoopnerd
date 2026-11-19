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

const MOVE = "🏀";
const TARGET = "🎯";
const UNUSED = "⬜";
const MISS = "❌";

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

export function moveGrid(
  solved: boolean,
  movesUsed: number,
  maxMoves?: number,
): string {
  const used = Math.max(0, movesUsed);
  if (!solved) {
    return `${MOVE.repeat(used)}${MISS}`;
  }
  const unused = maxMoves === undefined ? 0 : Math.max(0, maxMoves - used);
  return `${MOVE.repeat(Math.max(0, used - 1))}${TARGET}${UNUSED.repeat(unused)}`;
}

function score(solved: boolean, movesUsed: number, maxMoves?: number): string {
  const result = solved ? String(movesUsed) : "X";
  if (maxMoves !== undefined) return `${result}/${maxMoves}`;
  if (!solved) return result;
  return `${movesUsed} ${movesUsed === 1 ? "move" : "moves"}`;
}

export function buildShareText(result: ShareableResult, siteUrl: string): string {
  switch (result.kind) {
    case "daily":
      return [
        `HoopNerd Daily · ${formatShareDate(result.puzzleDate)}`,
        `${moveGrid(result.solved, result.movesUsed, result.maxMoves)} ${score(result.solved, result.movesUsed, result.maxMoves)}`,
        `${siteUrl}${soloHref("daily")}`,
      ].join("\n");
    case "puzzle":
      return [
        `HoopNerd Puzzle · ${result.maxMoves} moves`,
        `${moveGrid(result.solved, result.movesUsed, result.maxMoves)} ${score(result.solved, result.movesUsed, result.maxMoves)}`,
        `${siteUrl}${soloHref("puzzle", result.maxMoves)}`,
      ].join("\n");
    case "streak":
      return [
        "HoopNerd Streak",
        `🔥 ${result.streak} ${result.streak === 1 ? "teammate" : "teammates"} in a row${result.isNewBest ? " · new PB!" : ""}`,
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
