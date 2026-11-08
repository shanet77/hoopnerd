"use client";

import { useState, useMemo, type FormEvent } from "react";
import { ArrowRight, Bot, Brain, CircleX, Hourglass, Users } from "lucide-react";
import { Button } from "@repo/ui/button";
import { FeedbackBanner } from "@repo/ui/feedback-banner";
import type { GameRoomState, Player } from "@repo/types";
import { GameStatusBanner } from "./GameStatusBanner";
import { ChainBoard } from "./ChainBoard";
import { PlayerList } from "./PlayerList";
import { PlayerSearch } from "./PlayerSearch";
import { useStickToBottom } from "./useStickToBottom";
import type { PlayerSearchFilter } from "../../app/lib/usePlayerSearch";

/**
 * The season window clause shared by the chain intro and the move prompt.
 * Exported so surfaces can build their own copy without re-deriving it.
 */
export function describeSeasonWindow(roomState: GameRoomState): string {
  const { seasonYearMin, seasonYearMax } = roomState;
  return seasonYearMin !== undefined && seasonYearMax !== undefined
    ? ` during the ${seasonYearMin}\u2013${seasonYearMax} seasons`
    : " in the same season";
}

export interface GameBoardProps {
  roomState: GameRoomState;
  activePlayer: Player | null;
  isMyTurn: boolean;
  timeRemaining: number;
  cpuThinking: boolean;
  gameMessage: string;
  /**
   * True when the opponent is BronBot. A CPU room is always two-player, so
   * the "invite more players" prompt would be misleading there.
   */
  isCpuOpponent: boolean;
  /** Intro copy under the "Player Chain" heading; differs per surface. */
  chainSubtitle?: string;
  /** Submits the drafted move and reports whether it was accepted. */
  onSubmitMove: (player: Player) => Promise<{ success: boolean }>;
  /** Replaces the default turn/timer banner (e.g. solo streak header). */
  statusSlot?: React.ReactNode;
  /** Hides the room roster; solo runs have no room players to list. */
  showPlayerList?: boolean;
  /** Hides the "Make Your Move" prompt line; solo surfaces show their own. */
  showMovePrompt?: boolean;
  visibleChainTail?: number;
}

const Section = ({
  children,
  className = "",
  padding = "py-5",
}: {
  children: React.ReactNode;
  className?: string;
  padding?: string;
}) => (
  <section className={`${padding} ${className}`}>{children}</section>
);

/**
 * The shared in-game board: turn banner, feedback, flat chain tiles, roster,
 * move form, waiting states. Sections are separated by hairline dividers —
 * no cards anywhere.
 *
 * Owns the drafted-connection state so each surface only supplies game data
 * and a submit callback. Route-specific chrome (headers, sockets, game-over
 * screens, embed bridging) stays with the calling page.
 */
export function GameBoard({
  roomState,
  activePlayer,
  isMyTurn,
  timeRemaining,
  cpuThinking,
  gameMessage,
  isCpuOpponent,
  chainSubtitle,
  onSubmitMove,
  statusSlot,
  showPlayerList = true,
  showMovePrompt = true,
  visibleChainTail,
}: GameBoardProps) {
  const [connectedPlayer, setConnectedPlayer] = useState<Player | null>(null);
  const apiHost = process.env.NEXT_PUBLIC_API_HOST || "http://localhost:3001";

  const usedPlayerIds = useMemo(() => {
    const ids = new Set<number>();
    if (roomState.startingPlayer) ids.add(roomState.startingPlayer.id);
    for (const c of roomState.connections) {
      ids.add(c.fromPlayer.id);
      ids.add(c.toPlayer.id);
    }
    return Array.from(ids);
  }, [roomState.connections, roomState.startingPlayer]);

  const searchFilter: PlayerSearchFilter = useMemo(
    () => ({
      usedPlayerIds,
      seasonYearMin: roomState.seasonYearMin,
      seasonYearMax: roomState.seasonYearMax,
    }),
    [usedPlayerIds, roomState.seasonYearMin, roomState.seasonYearMax],
  );

  const isErrorMessage =
    gameMessage.includes("Invalid") || gameMessage.includes("not play with");
  const isInfoMessage =
    gameMessage !== "" &&
    !gameMessage.includes("Invalid") &&
    (gameMessage.includes("turn") || gameMessage.includes("thinking"));

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!connectedPlayer) return;

    const response = await onSubmitMove(connectedPlayer);
    if (response.success) {
      setConnectedPlayer(null);
    }
  };

  const chainStarted = roomState.gameStarted && roomState.startingPlayer;
  const chainScroll = useStickToBottom<HTMLElement>(roomState.connections.length);

  const divider = "border-t border-gray-200 dark:border-gray-700";

  return (
    <div className="@container/board">
      <div className="flex flex-col @4xl/board:grid @4xl/board:grid-cols-[minmax(0,1fr)_22rem] @4xl/board:gap-x-10 @4xl/board:items-start">
        <div className="contents @4xl/board:block @4xl/board:col-start-2 @4xl/board:row-start-1 @4xl/board:sticky @4xl/board:top-6">
          <Section
            padding="py-3 roomy:py-5"
            className="order-1 sticky top-0 z-10 bg-gray-50 dark:bg-gray-900 shadow-[0_1px_0] shadow-gray-200 dark:shadow-gray-700 @4xl/board:static @4xl/board:pt-0"
          >
            {statusSlot ?? (
              <GameStatusBanner
                roomState={roomState}
                activePlayer={activePlayer}
                isMyTurn={isMyTurn}
                timeRemaining={timeRemaining}
              />
            )}
          </Section>

          {isErrorMessage ? (
            <div className="order-1">
              <FeedbackBanner variant="error" icon={<CircleX className="h-5 w-5" />}>
                {gameMessage}
              </FeedbackBanner>
            </div>
          ) : null}

          {isInfoMessage ? (
            <div className="order-1 short:hidden">
              <FeedbackBanner variant="info">{gameMessage}</FeedbackBanner>
            </div>
          ) : null}

          {isMyTurn && roomState.gameStarted ? (
            <Section className={`order-3 ${divider}`}>
              <h2 className="text-xs font-bold uppercase tracking-widest text-success-dark dark:text-success-light mb-3">
                Make Your Move
              </h2>
              {showMovePrompt ? (
                <p className="text-gray-500 dark:text-gray-400 text-sm mb-4">
                  Connect a player to{" "}
                  <strong className="text-gray-800 dark:text-gray-100">
                    {roomState.lastConnectedPlayer?.name ||
                      roomState.startingPlayer?.name}
                  </strong>{" "}
                  who shared a team{describeSeasonWindow(roomState)}.
                </p>
              ) : null}
              <form onSubmit={onSubmit} className="space-y-3">
                <PlayerSearch
                  apiHost={apiHost}
                  selectedPlayer={connectedPlayer}
                  onSelect={setConnectedPlayer}
                  searchFilter={searchFilter}
                />
                <Button
                  type="submit"
                  disabled={!connectedPlayer}
                  variant="success"
                  className="w-full text-lg py-4"
                >
                  {connectedPlayer ? (
                    <span className="inline-flex items-center justify-center gap-2">
                      Submit Move <ArrowRight className="h-5 w-5" />
                    </span>
                  ) : (
                    "Select a Player"
                  )}
                </Button>
              </form>
            </Section>
          ) : null}

          {!isMyTurn && roomState.gameStarted ? (
            <Section className={`order-3 ${divider}`}>
              <div
                className={`px-4 py-4 rounded-md text-center font-bold text-gray-600 dark:text-gray-300 ${
                  cpuThinking
                    ? "bg-brand-50 dark:bg-brand-900/40"
                    : "bg-gray-100 dark:bg-gray-700"
                }`}
              >
                <span className={`inline-flex items-center gap-2 ${cpuThinking ? "animate-pulse" : ""}`}>
                  {cpuThinking ? (
                    <>
                      <Brain className="h-5 w-5 text-brand-600 dark:text-brand-300" aria-hidden="true" />
                      <Bot className="h-4 w-4" aria-hidden="true" />
                      CPU is thinking...
                    </>
                  ) : (
                    `Waiting for ${activePlayer?.name}'s move...`
                  )}
                </span>
              </div>
            </Section>
          ) : null}

          {!roomState.gameStarted && !isCpuOpponent ? (
            <Section className={`order-3 ${divider}`}>
              <div className="px-4 py-6 rounded-md bg-warning-light/50 dark:bg-warning-dark/20 text-center">
                <Users className="h-6 w-6 mx-auto mb-2 text-warning-dark dark:text-warning-light" aria-hidden="true" />
                <p className="font-bold text-warning-dark dark:text-warning-light">
                  Waiting for more players...
                </p>
                <p className="text-sm text-gray-600 dark:text-gray-300 mt-1">
                  Share the code to invite players.
                </p>
              </div>
            </Section>
          ) : null}

          {showPlayerList ? (
            <Section className={`order-4 ${divider}`}>
              <PlayerList players={roomState.players} activePlayer={activePlayer} />
            </Section>
          ) : null}
        </div>

        <section
          ref={chainScroll.ref}
          onScroll={chainScroll.onScroll}
          className="order-2 py-5 short:py-3 @4xl/board:col-start-1 @4xl/board:row-start-1 @4xl/board:pt-0 @4xl/board:sticky @4xl/board:top-6 @4xl/board:max-h-[calc(100dvh-9rem)] @4xl/board:overflow-y-auto @4xl/board:overscroll-contain"
        >
          <h2 className="font-title text-xl font-bold text-gray-800 dark:text-gray-100 mb-1">
            Player Chain
          </h2>
          {chainSubtitle ? (
            <p className="text-gray-500 dark:text-gray-400 text-sm mb-4 short:hidden">
              {chainSubtitle}
            </p>
          ) : null}
          {chainStarted ? (
            <ChainBoard
              startingPlayer={roomState.startingPlayer!}
              connections={roomState.connections}
              visibleTail={visibleChainTail}
            />
          ) : (
            <div className="flex items-center justify-center gap-2 py-8 text-gray-500 dark:text-gray-400">
              <Hourglass className="h-5 w-5" aria-hidden="true" />
              Waiting for the game to start...
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
