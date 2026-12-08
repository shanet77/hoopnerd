import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { GameRoomState, Player } from "@repo/types";
import { GameBoard } from "./GameBoard";

vi.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme: "light" }),
}));

vi.mock("./PlayerSearch", () => ({
  PlayerSearch: ({ onPick }: { onPick: (player: Player) => Promise<boolean> }) => {
    const [result, setResult] = React.useState("idle");
    return (
      <div>
        <span data-testid="pick-result">{result}</span>
        <button
          type="button"
          onClick={async () =>
            setResult(
              (await onPick({ id: 9, name: "Scottie Pippen", position: "SF" }))
                ? "accepted"
                : "rejected",
            )
          }
        >
          pick-pippen
        </button>
      </div>
    );
  },
}));

const pickedPlayer: Player = {
  id: 9,
  name: "Scottie Pippen",
  position: "SF",
};

const buildPlayer = (overrides: Partial<Player> = {}): Player => ({
  id: 1,
  name: "Michael Jordan",
  position: "SG",
  ...overrides,
});

const buildRoom = (overrides: Partial<GameRoomState> = {}): GameRoomState => ({
  roomId: "ROOM1",
  players: [],
  moves: [],
  currentPlayerIndex: 0,
  gameStarted: true,
  gameCompleted: false,
  winner: null,
  startingPlayer: { id: 1, name: "Michael Jordan", position: "SG" },
  connections: [],
  lastConnectedPlayer: null,
  friendsOnly: false,
  statsRecorded: false,
  ...overrides,
});

const defaultProps: React.ComponentProps<typeof GameBoard> = {
  roomState: buildRoom(),
  activePlayer: buildPlayer(),
  isMyTurn: true,
  timeRemaining: 30,
  turnSeconds: 30,
  cpuThinking: false,
  gameMessage: "Make your move",
  isCpuOpponent: false,
  onSubmitMove: vi.fn().mockResolvedValue({ success: true }),
};

const renderBoard = (
  overrides: Partial<React.ComponentProps<typeof GameBoard>> = {},
) => render(<GameBoard {...defaultProps} {...overrides} />);

describe("GameBoard move picking", () => {
  it("submits the picked player straight away", async () => {
    const onSubmitMove = vi.fn().mockResolvedValue({ success: true });
    renderBoard({ onSubmitMove });

    fireEvent.click(screen.getByText("pick-pippen"));

    await waitFor(() => expect(onSubmitMove).toHaveBeenCalledTimes(1));
    expect(onSubmitMove).toHaveBeenCalledWith(pickedPlayer);
    expect(await screen.findByTestId("pick-result")).toHaveTextContent("accepted");
  });

  it("reports a rejected pick back to the search", async () => {
    const onSubmitMove = vi.fn().mockResolvedValue({ success: false });
    renderBoard({ onSubmitMove });

    fireEvent.click(screen.getByText("pick-pippen"));

    await waitFor(() =>
      expect(screen.getByTestId("pick-result")).toHaveTextContent("rejected"),
    );
  });

  it("shows the search only on your turn", () => {
    renderBoard({ isMyTurn: false });

    expect(screen.queryByText("pick-pippen")).toBeNull();
  });
});

describe("GameBoard rejected moves", () => {
  it("shows the server's reason even when it is not worded as invalid", async () => {
    const onSubmitMove = vi
      .fn()
      .mockResolvedValue({ success: false, message: "Still processing your previous move." });
    renderBoard({ onSubmitMove, gameMessage: "" });

    fireEvent.click(screen.getByText("pick-pippen"));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Still processing your previous move.",
    );
  });

  it("falls back to a generic reason when the server gives none", async () => {
    const onSubmitMove = vi.fn().mockResolvedValue({ success: false });
    renderBoard({ onSubmitMove, gameMessage: "" });

    fireEvent.click(screen.getByText("pick-pippen"));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That move didn't go through. Try again.",
    );
  });

  it("clears the rejection once the turn passes", async () => {
    const onSubmitMove = vi
      .fn()
      .mockResolvedValue({ success: false, message: "Unknown player." });
    const { rerender } = renderBoard({ onSubmitMove, gameMessage: "" });

    fireEvent.click(screen.getByText("pick-pippen"));
    await screen.findByRole("alert");

    rerender(
      <GameBoard {...defaultProps} onSubmitMove={onSubmitMove} gameMessage="" isMyTurn={false} />,
    );

    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("GameBoard waiting states", () => {
  it("announces and highlights the card while the CPU is thinking", () => {
    renderBoard({ isMyTurn: false, cpuThinking: true });

    const callout = screen.getByText("Thinking...");
    expect(callout).toBeInTheDocument();
    expect(callout.closest('div[class*="bg-brand-50"]')).not.toBeNull();
  });

  it("shows whose move it is while waiting on another player", () => {
    renderBoard({
      isMyTurn: false,
      cpuThinking: false,
      activePlayer: buildPlayer({ id: 2, name: "Scottie Pippen" }),
    });

    const callout = screen.getByText("Waiting for Scottie Pippen...");
    expect(callout).toBeInTheDocument();
    expect(callout.closest('div[class*="bg-gray-100"]')).not.toBeNull();
  });

  it("invites players to join before a human game starts", () => {
    renderBoard({
      roomState: buildRoom({ gameStarted: false }),
      isMyTurn: false,
      isCpuOpponent: false,
    });

    expect(screen.getByText(/waiting for players/i)).toBeInTheDocument();
  });

  it("never invites players to join a CPU game", () => {
    renderBoard({
      roomState: buildRoom({ gameStarted: false }),
      isMyTurn: false,
      isCpuOpponent: true,
    });

    expect(screen.queryByText(/waiting for players/i)).toBeNull();
  });
});

describe("GameBoard feedback and copy", () => {
  it("renders an error banner for an invalid move", () => {
    renderBoard({ gameMessage: "Invalid: must have shared a team" });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Invalid: must have shared a team",
    );
  });

  it("renders an info banner for a turn message", () => {
    renderBoard({ gameMessage: "Nice chain, your turn is next" });

    expect(screen.getByRole("status")).toHaveTextContent(
      "Nice chain, your turn is next",
    );
  });

  it("waits for the game to start before drawing the chain", () => {
    renderBoard({ roomState: buildRoom({ gameStarted: false }) });

    expect(
      screen.getByText(/waiting to start/i),
    ).toBeInTheDocument();
  });

  it("draws the chain once the game has started", () => {
    renderBoard();

    expect(screen.queryByText(/waiting to start/i)).toBeNull();
  });

  it("hides the room roster for solo runs", () => {
    renderBoard({ showPlayerList: false });

    expect(screen.queryByText("Players in Room")).toBeNull();
    expect(screen.queryByText("No players yet...")).toBeNull();
  });
});
