"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, Check, Hourglass, Trophy } from "lucide-react";
import { Basketball } from "../../../components/icons/Basketball";
import { useParams, useSearchParams, useRouter } from "next/navigation";
import { Button } from "@repo/ui/button";
import { Badge } from "@repo/ui/badge";
import { ConfirmButton } from "../../../components/ConfirmButton";
import { SocketProvider, useSocket } from "../../lib/socket";
import { useGameRoom } from "../../lib/gameRoom/useGameRoom";
import {
  usePlayCpuAgain,
  type PlayCpuAgainStatus,
} from "../../lib/gameRoom/usePlayCpuAgain";
import { GameRoomState, Player } from "@repo/types";
import ClientOnly from "../../../components/ClientOnly";
import { InlineNamePrompt } from "../../../components/lobby/InlineNamePrompt";
import { getPlayerName, setPlayerName } from "../../lib/playerSession";
import { GameBoard } from "../../../components/game/GameBoard";
import { FinalChain } from "../../../components/game/FinalChain";
import { useVisibleChainTail } from "../../lib/useVisibleChainTail";

const MAX_NAME_LENGTH = 32;
const COPY_FEEDBACK_MS = 2000;

type CopyStatus = "idle" | "copied" | "failed";

const COPY_LABELS: Record<CopyStatus, { text: string; aria: string }> = {
  idle: { text: "Copy link", aria: "Copy invite link" },
  copied: { text: "Copied!", aria: "Invite link copied" },
  failed: {
    text: "Couldn't copy",
    aria: "Couldn't copy the invite link. Share the room code instead.",
  },
};

export function buildRoomHref(roomId: string, playerName: string): string {
  return `/room/${roomId}?playerName=${encodeURIComponent(playerName)}`;
}

export function buildInviteUrl(origin: string, roomId: string): string {
  return `${origin}/room/${roomId}`;
}

export default function Room() {
  return (
    <ClientOnly>
      <RoomGate />
    </ClientOnly>
  );
}

function RoomGate() {
  const params = useParams();
  const searchParams = useSearchParams();
  const roomId = params.roomId as string;
  const playerName = searchParams.get("playerName")?.trim() ?? "";

  if (!playerName) {
    return <JoinRoomPrompt roomId={roomId} />;
  }

  return (
    <SocketProvider>
      <GamePage key={roomId} roomId={roomId} playerName={playerName} />
    </SocketProvider>
  );
}

function JoinRoomPrompt({ roomId }: { roomId: string }) {
  const router = useRouter();
  const [name, setName] = useState(() => getPlayerName());
  const trimmedName = name.trim();
  const isValid = trimmedName.length > 0 && trimmedName.length <= MAX_NAME_LENGTH;

  const onJoin = (e: FormEvent) => {
    e.preventDefault();
    if (!isValid) return;
    setPlayerName(trimmedName);
    router.replace(buildRoomHref(roomId, trimmedName));
  };

  return (
    <main
      id="main-content"
      className="min-h-screen bg-gray-50 dark:bg-gray-900 flex items-center justify-center p-4"
    >
      <form onSubmit={onJoin} className="max-w-md w-full space-y-6">
        <div className="text-center space-y-2">
          <Basketball className="h-10 w-10 text-basketball mx-auto" aria-hidden="true" />
          <h1 className="font-title text-2xl font-bold text-gray-800 dark:text-gray-100">
            Join room {roomId}
          </h1>
          <p className="text-gray-600 dark:text-gray-300">
            Pick a name so your friends know who you are.
          </p>
        </div>
        <InlineNamePrompt value={name} onChange={setName} maxLength={MAX_NAME_LENGTH} />
        <Button type="submit" variant="primary" className="w-full" disabled={!isValid}>
          Join Room
        </Button>
        <Button
          variant="secondary"
          className="w-full"
          onClick={() => router.push("/")}
        >
          <span className="inline-flex items-center gap-1.5">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Lobby
          </span>
        </Button>
      </form>
    </main>
  );
}

function GamePage({ roomId, playerName }: { roomId: string; playerName: string }) {
  const { socket, isConnected: socketConnected } = useSocket();
  const router = useRouter();

  const {
    activePlayer,
    timeRemaining,
    turnSeconds,
    winner,
    winReason,
    roomState,
    gameMessage,
    isConnected,
    isMyTurn,
    isCpuOpponent,
    cpuThinking,
    myPlayerId,
    handleSubmitMove,
    handleLeaveRoom,
    handleRequestRematch,
  } = useGameRoom(socket, socketConnected, roomId, playerName);
  const visibleChainTail = useVisibleChainTail();

  const onLeave = () => {
    handleLeaveRoom();
    router.push("/");
  };

  const { status: cpuAgainStatus, playCpuAgain } = usePlayCpuAgain({
    socket,
    playerName,
    seasonYearMin: roomState?.seasonYearMin,
    seasonYearMax: roomState?.seasonYearMax,
    leaveCurrentGame: handleLeaveRoom,
    openRoom: (nextRoomId) => router.push(buildRoomHref(nextRoomId, playerName)),
  });

  if (!socket) {
    return (
      <main
        id="main-content"
        className="min-h-screen bg-gray-50 dark:bg-gray-900 flex items-center justify-center p-4"
      >
        <div className="max-w-md w-full text-center space-y-3">
          <Basketball className="h-10 w-10 text-basketball animate-spin mx-auto" aria-hidden="true" />
          <h2 className="font-title text-xl font-bold text-gray-800 dark:text-gray-100">
            Connecting...
          </h2>
          <p className="text-gray-500 dark:text-gray-400" role="status" aria-live="polite">
            Preparing your session.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main id="main-content" className="min-h-screen bg-gray-50 dark:bg-gray-900 py-6 px-4">
      <div className="max-w-2xl lg:max-w-5xl mx-auto space-y-4">
        <p className="sr-only" role="status" aria-live="polite">
          {gameMessage}
        </p>

        <GameHeader
          roomId={roomId}
          isConnected={isConnected}
          onLeave={onLeave}
          confirmLeave={Boolean(roomState?.gameStarted && !winner)}
          seasonYearMin={roomState?.seasonYearMin}
          seasonYearMax={roomState?.seasonYearMax}
        />

        {winner ? (
          <GameOverScreen
            winner={winner}
            winReason={winReason}
            roomState={roomState}
            onLeave={onLeave}
            primaryAction={
              isCpuOpponent ? (
                <PlayCpuAgainAction status={cpuAgainStatus} onPlay={playCpuAgain} />
              ) : roomState ? (
                <RematchAction
                  players={roomState.players}
                  readyIds={roomState.rematchReadyIds ?? []}
                  myPlayerId={myPlayerId}
                  onRequest={handleRequestRematch}
                />
              ) : null
            }
          />
        ) : roomState ? (
          <GameBoard
            roomState={roomState}
            activePlayer={activePlayer}
            isMyTurn={isMyTurn}
            timeRemaining={timeRemaining}
            turnSeconds={turnSeconds}
            cpuThinking={cpuThinking}
            gameMessage={gameMessage}
            isCpuOpponent={isCpuOpponent}
            onSubmitMove={handleSubmitMove}
            visibleChainTail={visibleChainTail}
          />
        ) : (
          <div className="text-center py-10 space-y-3">
            <Basketball className="h-10 w-10 text-basketball animate-spin mx-auto" aria-hidden="true" />
            <h2 className="font-title text-xl font-bold text-gray-800 dark:text-gray-100">
              Joining Room...
            </h2>
            <p className="text-gray-500 dark:text-gray-400">Loading room details.</p>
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

function GameHeader({
  roomId,
  isConnected,
  onLeave,
  confirmLeave,
  seasonYearMin,
  seasonYearMax,
}: {
  roomId: string;
  isConnected: boolean;
  onLeave: () => void;
  confirmLeave: boolean;
  seasonYearMin?: number;
  seasonYearMax?: number;
}) {
  const [copyStatus, setCopyStatus] = useState<CopyStatus>("idle");

  const copyInviteLink = async () => {
    try {
      await navigator.clipboard.writeText(
        buildInviteUrl(window.location.origin, roomId),
      );
      setCopyStatus("copied");
    } catch {
      setCopyStatus("failed");
    }
    setTimeout(() => setCopyStatus("idle"), COPY_FEEDBACK_MS);
  };

  return (
    <div className="flex items-center justify-between">
      <ConfirmButton
        variant="secondary"
        size="sm"
        onConfirm={onLeave}
        requireConfirm={confirmLeave}
        confirmLabel="Tap again to forfeit"
        aria-label="Leave room and return to lobby"
      >
        <span className="inline-flex items-center gap-1.5">
          <ArrowLeft className="h-4 w-4" />
          Leave
        </span>
      </ConfirmButton>
      <Badge
        variant={isConnected ? "success" : "error"}
        size="sm"
        aria-live="polite"
      >
        {isConnected ? "Online" : "Offline"}
      </Badge>
      <div className="flex items-center gap-2">
        <div
          className="flex items-center gap-2 bg-gray-100 dark:bg-gray-800 px-3 py-1.5 rounded-md"
          role="group"
          aria-label={`Room code ${roomId}`}
        >
          <Basketball className="h-5 w-5 text-basketball" />
          <span className="font-bold text-gray-700 dark:text-gray-300">{roomId}</span>
          <button
            type="button"
            onClick={copyInviteLink}
            className={`inline-flex items-center min-h-8 min-w-11 -my-1.5 px-2 rounded text-xs font-bold transition-colors hover:bg-gray-200 dark:hover:bg-gray-700 ${
              copyStatus === "failed"
                ? "text-error"
                : "text-brand-600 hover:text-brand-800"
            }`}
            aria-label={COPY_LABELS[copyStatus].aria}
          >
            {COPY_LABELS[copyStatus].text}
          </button>
          <span className="sr-only" role="status" aria-live="polite">
            {copyStatus === "idle" ? "" : COPY_LABELS[copyStatus].aria}
          </span>
        </div>
        {seasonYearMin !== undefined && seasonYearMax !== undefined && (
          <Badge variant="info" size="sm">
            {seasonYearMin}–{seasonYearMax}
          </Badge>
        )}
      </div>
    </div>
  );
}

function GameOverScreen({
  winner,
  winReason,
  roomState,
  onLeave,
  primaryAction,
}: {
  winner: Player;
  winReason: string;
  roomState: GameRoomState | null;
  onLeave: () => void;
  primaryAction?: ReactNode;
}) {
  return (
    <div className="space-y-6">
      <div className="text-center py-10 space-y-3">
        <Trophy className="h-14 w-14 text-warning mx-auto" aria-hidden="true" />
        <h2 className="font-title text-3xl font-bold text-warning-dark dark:text-warning-light">
          {winner.name} Wins!
        </h2>
        <p className="text-gray-600 dark:text-gray-300 font-medium">{winReason}</p>
      </div>
      <FinalChain
        startingPlayer={roomState?.startingPlayer}
        connections={roomState?.connections ?? []}
      />
      <div className="flex items-start gap-3">
        {primaryAction}
        <Button variant="secondary" className="flex-1" onClick={onLeave}>
          Back to Lobby
        </Button>
      </div>
    </div>
  );
}

function RematchAction({
  players,
  readyIds,
  myPlayerId,
  onRequest,
}: {
  players: Player[];
  readyIds: number[];
  myPlayerId: number | null;
  onRequest: () => void;
}) {
  const ready = new Set(readyIds);
  const iAmReady = myPlayerId !== null && ready.has(myPlayerId);
  const waitingFor = players.filter(
    (player) => player.id !== myPlayerId && !ready.has(player.id),
  );
  const opponentsGone = players.length < 2;

  const label = opponentsGone
    ? "Opponent left"
    : iAmReady
      ? `Waiting for ${waitingFor.map((player) => player.name).join(", ")}`
      : "Rematch";

  return (
    <div className="flex-1 space-y-2">
      <Button
        variant="primary"
        className="w-full"
        onClick={onRequest}
        disabled={opponentsGone || iAmReady}
      >
        {label}
      </Button>
      {players.length > 1 ? (
        <ul
          aria-label="Rematch status"
          aria-live="polite"
          className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-sm text-gray-600 dark:text-gray-300"
        >
          {players.map((player) => {
            const isReady = ready.has(player.id);
            const name = player.id === myPlayerId ? "You" : player.name;
            return (
              <li key={player.id} className="inline-flex items-center gap-1">
                {isReady ? (
                  <Check className="h-4 w-4 text-success" aria-hidden="true" />
                ) : (
                  <Hourglass className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {name}
                  <span className="sr-only">
                    {isReady ? ", ready" : ", not ready yet"}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

function PlayCpuAgainAction({
  status,
  onPlay,
}: {
  status: PlayCpuAgainStatus;
  onPlay: () => void;
}) {
  return (
    <div className="flex-1 space-y-2">
      <Button
        variant="primary"
        className="w-full"
        onClick={onPlay}
        disabled={status === "starting"}
      >
        {status === "starting" ? "Starting..." : "Play CPU Again"}
      </Button>
      {status === "failed" ? (
        <p role="alert" className="text-sm font-semibold text-error text-center">
          Couldn't start a new game. Try again.
        </p>
      ) : null}
    </div>
  );
}
