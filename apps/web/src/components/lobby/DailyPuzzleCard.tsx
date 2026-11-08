"use client";

import { CalendarCheck, CalendarDays } from "lucide-react";
import { Button } from "@repo/ui/button";
import type { DailyPuzzleResult } from "@repo/types";

const formatPuzzleDate = (puzzleDate: string) => {
  const date = new Date(`${puzzleDate}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return puzzleDate;
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
};

const resultSummary = (result: DailyPuzzleResult) =>
  result.solved
    ? `Solved in ${result.movesUsed} ${result.movesUsed === 1 ? "move" : "moves"}`
    : "Out of moves. New puzzle tomorrow.";

export function DailyPuzzleCard({
  puzzleDate,
  result,
  disabled,
  onPlay,
}: {
  puzzleDate: string;
  result: DailyPuzzleResult | null;
  disabled?: boolean;
  onPlay: () => void;
}) {
  const played = result !== null;
  const Icon = played ? CalendarCheck : CalendarDays;

  return (
    <section
      aria-labelledby="daily-puzzle-heading"
      className="rounded-xl border-2 border-basketball/40 bg-white p-4 space-y-3 dark:bg-gray-800"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <Icon className="h-5 w-5 text-basketball" aria-hidden="true" />
          <h2
            id="daily-puzzle-heading"
            className="font-title text-lg font-bold uppercase tracking-tight text-gray-800 dark:text-gray-100"
          >
            Today&apos;s Puzzle
          </h2>
        </div>
        {puzzleDate && (
          <span className="text-xs font-semibold uppercase tracking-wide text-gray-600 dark:text-gray-400">
            {formatPuzzleDate(puzzleDate)}
          </span>
        )}
      </div>

      {played && (
        <p
          className={`text-sm font-medium ${
            result.solved
              ? "text-success-dark dark:text-success-light"
              : "text-gray-600 dark:text-gray-300"
          }`}
        >
          {resultSummary(result)}
        </p>
      )}

      <Button
        onClick={onPlay}
        disabled={disabled}
        variant={played ? "secondary" : "primary"}
        size={played ? "md" : "lg"}
        className="w-full"
      >
        {played ? "View Result" : "Play Today's Puzzle"}
      </Button>
    </section>
  );
}
