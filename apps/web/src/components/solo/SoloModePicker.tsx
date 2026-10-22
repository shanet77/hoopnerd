"use client";

import { Button } from "@repo/ui/button";
import type { SoloMode } from "@repo/types";

const DIFFICULTIES = [
  { maxMoves: 3, label: "≤3" },
  { maxMoves: 5, label: "≤5" },
  { maxMoves: 7, label: "≤7" },
];

const MODES: Array<{ mode: SoloMode; label: string }> = [
  { mode: "daily", label: "Daily" },
  { mode: "streak", label: "Streak" },
  { mode: "puzzle", label: "Puzzle" },
];

export function SoloModePicker({
  mode,
  maxMoves,
  disabled,
  onModeChange,
  onMaxMovesChange,
}: {
  mode: SoloMode;
  maxMoves: number;
  disabled?: boolean;
  onModeChange: (mode: SoloMode) => void;
  onMaxMovesChange: (maxMoves: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800">
      <div className="flex items-center gap-2">
        <span className="text-[11px] font-bold uppercase tracking-widest text-gray-400 dark:text-gray-500">
          Mode
        </span>
        {MODES.map((option) => (
          <Button
            key={option.mode}
            variant={mode === option.mode ? "primary" : "outline"}
            size="sm"
            disabled={disabled}
            aria-pressed={mode === option.mode}
            onClick={() => onModeChange(option.mode)}
          >
            {option.label}
          </Button>
        ))}
      </div>
      {mode === "puzzle" && (
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-widest text-gray-400 dark:text-gray-500">
            Moves
          </span>
          {DIFFICULTIES.map((difficulty) => (
            <Button
              key={difficulty.maxMoves}
              variant={
                maxMoves === difficulty.maxMoves ? "secondary" : "outline"
              }
              size="sm"
              disabled={disabled}
              aria-pressed={maxMoves === difficulty.maxMoves}
              onClick={() => onMaxMovesChange(difficulty.maxMoves)}
            >
              {difficulty.label}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
