"use client";

import { ConfirmButton } from "../ConfirmButton";
import type { Player } from "@repo/types";

export function SoloPuzzleStatusCard({
  startPlayer,
  targetPlayer,
  movesUsed,
  maxMoves,
  onEndRun,
}: {
  startPlayer?: Player | null;
  targetPlayer: Player;
  movesUsed: number;
  maxMoves: number;
  onEndRun: () => void;
}) {
  const remaining = Math.max(0, maxMoves - movesUsed);

  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-orange-200 bg-orange-50 p-3 dark:border-orange-900 dark:bg-orange-950/40">
        <p className="text-[11px] font-bold uppercase tracking-widest text-gray-500 dark:text-gray-400">
          Connect
        </p>
        <p className="font-title font-bold text-gray-800 dark:text-gray-100">
          {startPlayer?.name ?? "Start"}{" "}
          <span aria-hidden="true" className="text-basketball">
            &rarr;
          </span>{" "}
          {targetPlayer.name}
        </p>
      </div>
      <div className="flex items-center justify-between">
        <div className="flex items-baseline gap-3">
          <span
            className="font-title text-3xl font-bold text-gray-800 dark:text-gray-100 tabular-nums"
            aria-live="polite"
            aria-label={`${remaining} moves remaining`}
          >
            {remaining}
          </span>
          <span className="text-[11px] font-bold uppercase tracking-widest text-gray-600 dark:text-gray-400">
            {remaining === 1 ? "move left" : "moves left"}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-sm font-medium text-gray-500 dark:text-gray-400">
            Used {movesUsed}/{maxMoves}
          </span>
          <ConfirmButton
            variant="outline"
            size="sm"
            onConfirm={onEndRun}
            confirmLabel="Tap again to give up"
          >
            Give Up
          </ConfirmButton>
        </div>
      </div>
    </div>
  );
}
