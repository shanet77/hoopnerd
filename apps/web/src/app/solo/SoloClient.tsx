"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, CalendarDays, Flame, Medal, Puzzle } from "lucide-react";
import { Button } from "@repo/ui/button";
import type { SoloMode } from "@repo/types";
import { SocketProvider, useSocket } from "../lib/socket";
import { useSoloRun } from "../lib/useSoloRun";
import { useVisibleChainTail } from "../lib/useVisibleChainTail";
import { getPlayerName, setPlayerName } from "../lib/playerSession";
import { trackEvent } from "../lib/analytics";
import { parseSoloRoute, soloHref } from "../lib/soloRoute";
import ClientOnly from "../../components/ClientOnly";
import { InlineNamePrompt } from "../../components/lobby/InlineNamePrompt";
import { GameBoard } from "../../components/game/GameBoard";
import { Basketball } from "../../components/icons/Basketball";
import { SoloStatusCard } from "../../components/solo/SoloStatusCard";
import { SoloPuzzleStatusCard } from "../../components/solo/SoloPuzzleStatusCard";
import { SoloModePicker } from "../../components/solo/SoloModePicker";
import { SoloDailyDoneCard } from "../../components/solo/SoloDailyDoneCard";
import { SoloEndScreen } from "../../components/solo/SoloEndScreen";
import { FinalChain } from "../../components/game/FinalChain";
import { ShareResultButton } from "../../components/solo/ShareResultButton";
import { ConfirmButton } from "../../components/ConfirmButton";
import {
  buildShareText,
  toShareableResult,
  type ShareableResult,
} from "../lib/shareResult";
import { SITE_URL } from "../lib/seo";

const MODE_INTRO: Record<SoloMode, { title: string; Icon: typeof Flame }> = {
  daily: { title: "Daily Puzzle", Icon: CalendarDays },
  streak: { title: "Streak", Icon: Flame },
  puzzle: { title: "Puzzle", Icon: Puzzle },
};

export default function Solo() {
  return (
    <ClientOnly>
      <SocketProviderWrapper />
    </ClientOnly>
  );
}

function SocketProviderWrapper() {
  return (
    <SocketProvider>
      <SoloPage />
    </SocketProvider>
  );
}

function SoloPage() {
  const { socket, isConnected: socketConnected } = useSocket();
  const router = useRouter();
  const [playerName, setPlayerNameState] = useState<string>(() =>
    getPlayerName(),
  );
  const [initialRoute] = useState(() => parseSoloRoute(window.location.search));
  const [mode, setMode] = useState<SoloMode>(initialRoute.mode);
  const [maxMoves, setMaxMoves] = useState(initialRoute.maxMoves);

  useEffect(() => {
    const href = soloHref(mode, maxMoves);
    if (`${window.location.pathname}${window.location.search}` !== href) {
      window.history.replaceState(null, "", href);
    }
  }, [mode, maxMoves]);

  const {
    runState,
    gameMessage,
    personalBest,
    endInfo,
    dailyResult,
    isStarting,
    handleSubmitMove,
    handleEndRun,
    handleNewRun,
  } = useSoloRun(socket, socketConnected, playerName, mode, maxMoves);
  const visibleChainTail = useVisibleChainTail();

  useEffect(() => {
    if (!runState) return;
    const puzzle = runState.puzzle;
    if (puzzle?.puzzleDate) {
      setMode("daily");
    } else if (puzzle) {
      setMode("puzzle");
      setMaxMoves(puzzle.maxMoves);
    } else {
      setMode("streak");
    }
  }, [runState?.roomId, runState?.puzzle]);

  const canSwitchMode =
    !runState || runState.gameCompleted || runState.moves.length === 0;

  const switchMode = (nextMode: SoloMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    handleNewRun();
  };

  const switchMaxMoves = (nextMaxMoves: number) => {
    if (nextMaxMoves === maxMoves) return;
    setMaxMoves(nextMaxMoves);
    handleNewRun();
  };

  const onLeave = () => {
    router.push("/");
  };

  if (!playerName) {
    const intro = MODE_INTRO[mode];
    return (
      <main
        id="main-content"
        className="min-h-screen bg-gray-50 dark:bg-gray-900 flex items-center justify-center p-4"
      >
        <div className="max-w-md w-full space-y-6">
          <div className="text-center space-y-2">
            <intro.Icon
              className="h-10 w-10 text-basketball mx-auto"
              aria-hidden="true"
            />
            <h2 className="font-title text-2xl font-bold text-gray-800 dark:text-gray-100">
              {intro.title}
            </h2>
          </div>
          <InlineNamePrompt
            value={playerName}
            onChange={(value) => {
              setPlayerNameState(value);
              setPlayerName(value);
            }}
          />
          <Button
            variant="secondary"
            className="w-full"
            onClick={onLeave}
            aria-label="Back to lobby"
          >
            <span className="inline-flex items-center gap-1.5">
              <ArrowLeft className="h-4 w-4" />
              Back to Lobby
            </span>
          </Button>
        </div>
      </main>
    );
  }

  const streak = runState?.moves.length ?? 0;
  const isDaily = mode === "daily";
  const isPuzzle = Boolean(runState?.puzzle);
  const puzzle = runState?.puzzle;
  const showStreakBadges = !isDaily && !isPuzzle;
  const runInProgress = Boolean(
    runState && !runState.gameCompleted && !endInfo && streak > 0,
  );
  const renderShare = (
    result: ShareableResult | null,
    variant: "primary" | "basketball",
  ) =>
    result ? (
      <ShareResultButton
        text={buildShareText(result, SITE_URL)}
        variant={variant}
        onShare={(outcome) =>
          trackEvent("solo_share", { mode: result.kind, outcome })
        }
      />
    ) : undefined;

  return (
    <main
      id="main-content"
      className="min-h-screen bg-gray-50 dark:bg-gray-900 py-6 px-4"
    >
      <div className="max-w-2xl mx-auto space-y-4">
        <p className="sr-only" role="status" aria-live="polite">
          {gameMessage}
        </p>

        <div className="flex items-center justify-between">
          <ConfirmButton
            variant="secondary"
            size="sm"
            onConfirm={onLeave}
            requireConfirm={runInProgress}
            confirmLabel="Tap again to leave"
            aria-label="Leave solo run and return to lobby"
          >
            <span className="inline-flex items-center gap-1.5">
              <ArrowLeft className="h-4 w-4" />
              Leave
            </span>
          </ConfirmButton>
          <div className="flex items-center gap-2">
            {showStreakBadges && (
              <div className="flex items-center gap-2 bg-gray-100 dark:bg-gray-800 px-3 py-1.5 rounded-md">
                <span
                  className="font-bold text-gray-700 dark:text-gray-300"
                  aria-label={`Current streak ${streak}`}
                >
                  🔥 {streak}
                </span>
              </div>
            )}
            {showStreakBadges && (
              <div className="flex items-center gap-2 bg-gray-100 dark:bg-gray-800 px-3 py-1.5 rounded-md">
                <Medal className="h-5 w-5 text-basketball" aria-hidden="true" />
                <span
                  className="font-bold text-gray-700 dark:text-gray-300"
                  aria-label={`Personal best ${personalBest}`}
                >
                  PB {personalBest}
                </span>
              </div>
            )}
          </div>
        </div>

        {canSwitchMode && !endInfo && (
          <SoloModePicker
            mode={mode}
            maxMoves={maxMoves}
            disabled={isStarting}
            onModeChange={switchMode}
            onMaxMovesChange={switchMaxMoves}
          />
        )}

        {endInfo ? (
          <SoloEndScreen
            endInfo={endInfo}
            personalBest={personalBest}
            isPuzzle={isPuzzle}
            isDaily={isDaily}
            share={renderShare(
              toShareableResult({ endInfo, isDaily, puzzle }),
              isDaily ? "primary" : "basketball",
            )}
            chain={
              <FinalChain
                title="Your chain"
                startingPlayer={runState?.startingPlayer}
                connections={runState?.connections ?? []}
              />
            }
            onNewRun={() => {
              trackEvent("solo_play_again", {});
              handleNewRun();
            }}
            onLeave={onLeave}
          />
        ) : dailyResult ? (
          <SoloDailyDoneCard
            result={dailyResult}
            share={renderShare({ kind: "daily", ...dailyResult }, "primary")}
          />
        ) : runState ? (
          <GameBoard
            roomState={runState}
            activePlayer={null}
            isMyTurn={!runState.gameCompleted}
            timeRemaining={0}
            turnSeconds={0}
            cpuThinking={false}
            gameMessage={gameMessage}
            isCpuOpponent={false}
            showPlayerList={false}
            onSubmitMove={handleSubmitMove}
            visibleChainTail={visibleChainTail}
            statusSlot={
              puzzle ? (
                <SoloPuzzleStatusCard
                  startPlayer={runState.startingPlayer}
                  targetPlayer={puzzle.targetPlayer}
                  movesUsed={runState.moves.length}
                  maxMoves={puzzle.maxMoves}
                  onEndRun={handleEndRun}
                />
              ) : (
                <SoloStatusCard
                  streak={streak}
                  personalBest={personalBest}
                  onEndRun={handleEndRun}
                />
              )
            }
          />
        ) : (
          <div className="text-center py-10 space-y-3">
            <Basketball
              className="h-10 w-10 text-basketball animate-spin mx-auto"
              aria-hidden="true"
            />
            <h2 className="font-title text-xl font-bold text-gray-800 dark:text-gray-100">
              Starting Run...
            </h2>
            <p
              className="text-gray-500 dark:text-gray-400"
              role="status"
              aria-live="polite"
            >
              {isStarting
                ? mode === "daily"
                  ? "Building today's puzzle."
                  : mode === "puzzle"
                    ? "Building your puzzle."
                    : "Picking your starting player."
                : "Run unavailable."}
            </p>
            {gameMessage && (
              <p className="text-sm font-semibold text-warning-dark dark:text-warning-light">
                {gameMessage}
              </p>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
