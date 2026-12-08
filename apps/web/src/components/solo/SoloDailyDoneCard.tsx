"use client";

import { CalendarCheck } from "lucide-react";
import type { DailyPuzzleResult } from "@repo/types";
import type { ReactNode } from "react";

export function SoloDailyDoneCard({
  result,
  share,
}: {
  result: DailyPuzzleResult;
  share?: ReactNode;
}) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-6 text-center space-y-2 dark:border-gray-700 dark:bg-gray-800">
      <CalendarCheck
        className="h-10 w-10 text-basketball mx-auto"
        aria-hidden="true"
      />
      <h2 className="font-title text-2xl font-bold text-gray-800 dark:text-gray-100">
        {result.solved
          ? `Solved in ${result.movesUsed} ${
              result.movesUsed === 1 ? "move" : "moves"
            }`
          : "Out of moves"}
      </h2>
      {share && <div className="pt-2">{share}</div>}
    </div>
  );
}
