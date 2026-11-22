import React from "react";
import { Player, GameRoomState } from "@repo/types";
import { TimerBar } from "@repo/ui/timer-bar";

interface GameStatusBannerProps {
  roomState: GameRoomState;
  activePlayer: Player | null;
  isMyTurn: boolean;
  timeRemaining: number;
  turnSeconds: number;
}

const LOW_TIME_THRESHOLDS = [5, 10];

export const describeLowTime = (
  timeRemaining: number,
  isMyTurn: boolean,
): string => {
  if (!isMyTurn) return "";
  const threshold = LOW_TIME_THRESHOLDS.find((seconds) => timeRemaining <= seconds);
  return threshold ? `${threshold} seconds left` : "";
};

export function GameStatusBanner({
  roomState,
  activePlayer,
  isMyTurn,
  timeRemaining,
  turnSeconds,
}: GameStatusBannerProps) {
  const isUrgent = timeRemaining <= 5;
  const isCpuTurn = activePlayer?.isCpu ?? false;
  const moveCount = roomState.moves.length;

  return (
    <div>
      <div className="flex items-center roomy:items-end justify-between gap-3 mb-2">
        <div className="min-w-0">
          <p
            className="font-title text-lg roomy:text-2xl font-bold text-gray-800 dark:text-gray-100 leading-tight truncate"
            aria-live="polite"
          >
            {isMyTurn ? "Your turn" : activePlayer?.name}
            {isCpuTurn && !isMyTurn ? " (CPU)" : ""}
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="roomy:hidden text-[11px] font-bold uppercase tracking-widest text-gray-600 dark:text-gray-400">
            {moveCount} moves
          </span>
          <span
            className={`font-title text-2xl roomy:text-3xl font-bold tabular-nums ${
              isUrgent ? "text-error countdown-pulse" : "text-gray-700 dark:text-gray-300"
            }`}
          >
            {timeRemaining}s
          </span>
        </div>
      </div>
      <p className="sr-only" aria-live="assertive">
        {describeLowTime(timeRemaining, isMyTurn)}
      </p>
      <TimerBar value={timeRemaining} max={turnSeconds} urgentThreshold={5} />
      <p className="hidden roomy:block mt-2 text-xs font-bold uppercase tracking-widest text-gray-600 dark:text-gray-400">
        {moveCount} moves made
      </p>
    </div>
  );
}
