"use client";

import { Flame, Puzzle } from "lucide-react";
import { PUZZLE_MOVE_OPTIONS } from "../../app/lib/soloRoute";

const tileClass =
  "rounded-xl border-2 border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800";

const tileLabelClass =
  "flex items-center gap-1.5 font-bold text-gray-800 dark:text-gray-100";

export function SoloModeTiles({
  personalBest,
  disabled,
  onStreak,
  onPuzzle,
}: {
  personalBest: number;
  disabled?: boolean;
  onStreak: () => void;
  onPuzzle: (maxMoves: number) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <button
        type="button"
        onClick={onStreak}
        disabled={disabled}
        aria-label={`Play Streak. Personal best ${personalBest}`}
        className={`${tileClass} text-left transition-all duration-150 hover:border-basketball active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-gray-200 dark:disabled:hover:border-gray-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300`}
      >
        <span className={tileLabelClass}>
          <Flame className="h-4 w-4 text-basketball" aria-hidden="true" />
          Streak
        </span>
        <span className="mt-1 block text-xs text-gray-600 dark:text-gray-400">
          Chain as long as you can
        </span>
        <span className="mt-2 block text-sm font-semibold text-gray-700 dark:text-gray-300">
          PB {personalBest}
        </span>
      </button>

      <div
        role="group"
        aria-labelledby="puzzle-tile-label"
        className={tileClass}
      >
        <span id="puzzle-tile-label" className={tileLabelClass}>
          <Puzzle className="h-4 w-4 text-basketball" aria-hidden="true" />
          Puzzle
        </span>
        <span className="mt-1 block text-xs text-gray-600 dark:text-gray-400">
          Pick a move limit
        </span>
        <div className="mt-2 flex gap-1.5">
          {PUZZLE_MOVE_OPTIONS.map((moves) => (
            <button
              key={moves}
              type="button"
              onClick={() => onPuzzle(moves)}
              disabled={disabled}
              aria-label={`Play Puzzle with ${moves} moves or fewer`}
              className="flex-1 rounded-md border-2 border-gray-300 py-1 text-sm font-bold text-gray-700 transition-all duration-150 hover:border-basketball hover:text-basketball active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-gray-300 disabled:hover:text-gray-700 dark:border-gray-600 dark:text-gray-300 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
            >
              ≤{moves}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
