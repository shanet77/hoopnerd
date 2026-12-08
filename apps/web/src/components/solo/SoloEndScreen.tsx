"use client";

import { Trophy } from "lucide-react";
import { Button } from "@repo/ui/button";
import { FeedbackBanner } from "@repo/ui/feedback-banner";
import type { Player, SoloEndReason } from "@repo/types";
import type { ReactNode } from "react";

const END_REASON_COPY: Record<SoloEndReason, string | null> = {
  stuck: "Dead end",
  repeat: "Player already used",
  invalid: "Never teammates",
  forfeit: null,
  solved: null,
  out_of_moves: null,
};

export function SoloEndScreen({
  endInfo,
  personalBest,
  isPuzzle = false,
  isDaily = false,
  share,
  chain,
  onNewRun,
  onLeave,
}: {
  endInfo: {
    streak: number;
    endReason?: SoloEndReason;
    isNewBest: boolean;
    message: string;
    solved?: boolean;
    movesRemaining?: number;
    solution?: Player[];
  };
  personalBest: number;
  isPuzzle?: boolean;
  isDaily?: boolean;
  share?: ReactNode;
  chain?: ReactNode;
  onNewRun: () => void;
  onLeave: () => void;
}) {
  const solved = endInfo.solved ?? endInfo.endReason === "solved";
  const reasonCopy = endInfo.endReason
    ? END_REASON_COPY[endInfo.endReason]
    : endInfo.message;
  const title = isDaily
    ? solved
      ? "Solved!"
      : endInfo.endReason === "out_of_moves"
        ? "Out of Moves"
        : "Puzzle Over"
    : isPuzzle
      ? solved
        ? `Solved in ${endInfo.streak} ${endInfo.streak === 1 ? "move" : "moves"}!`
        : endInfo.endReason === "out_of_moves"
          ? "Out of Moves"
          : "Puzzle Over"
      : `${endInfo.streak}-Player Streak`;

  return (
    <div className="space-y-6">
      <div className="text-center py-10 space-y-3">
        <Trophy
          className={`h-14 w-14 mx-auto ${
            solved ? "text-success" : "text-warning"
          }`}
          aria-hidden="true"
        />
        <h2
          className={`font-title text-3xl font-bold ${
            solved
              ? "text-success-dark dark:text-success-light"
              : "text-warning-dark dark:text-warning-light"
          }`}
        >
          {title}
        </h2>
        {reasonCopy && (
          <p className="text-gray-600 dark:text-gray-300 font-medium">
            {reasonCopy}
          </p>
        )}
        {endInfo.solution && endInfo.solution.length > 0 && (
          <div className="mx-auto max-w-sm rounded-lg border border-gray-200 bg-gray-50 p-3 text-left dark:border-gray-700 dark:bg-gray-800">
            <p className="mb-1 text-[11px] font-bold uppercase tracking-widest text-gray-600 dark:text-gray-400">
              One solution
            </p>
            <p className="text-sm font-medium text-gray-700 dark:text-gray-200">
              {endInfo.solution.map((player) => player.name).join(" → ")}
            </p>
          </div>
        )}
        {!isPuzzle && !isDaily && endInfo.isNewBest && (
          <div className="pt-2">
            <FeedbackBanner variant="success">
              New personal best!
            </FeedbackBanner>
          </div>
        )}
        {!isPuzzle && !isDaily && !endInfo.isNewBest && (
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Personal best: {personalBest}
          </p>
        )}
      </div>
      {chain}
      {share}
      <div className="flex gap-3">
        {!isDaily && (
          <Button variant="primary" className="flex-1" onClick={onNewRun}>
            Play Again
          </Button>
        )}
        <Button variant="secondary" className="flex-1" onClick={onLeave}>
          Back to Lobby
        </Button>
      </div>
    </div>
  );
}
