import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { GameRoomState, Player } from "@repo/types";
import Room from "./page";
import { buildInviteUrl, buildRoomHref } from "./RoomClient";

const { useSocketMock, useGameRoomMock, routerMock, searchParamsState, createCpuGameMock } = vi.hoisted(() => ({
  createCpuGameMock: vi.fn(),
  useSocketMock: vi.fn(),
  useGameRoomMock: vi.fn(),
  routerMock: { push: vi.fn(), replace: vi.fn() },
  searchParamsState: { playerName: "Tim" as string | null },
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ roomId: "ROOM1" }),
  useSearchParams: () => ({
    get: (key: string) => {
      if (key === "playerName") return searchParamsState.playerName;
      return null;
    },
  }),
  useRouter: () => routerMock,
}));

vi.mock("../../lib/socket", () => ({
  SocketProvider: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  useSocket: () => useSocketMock(),
  joinRoom: vi.fn(),
  submitMove: vi.fn(),
  leaveRoom: vi.fn(),
  createCpuGame: (...args: unknown[]) => createCpuGameMock(...args),
}));

vi.mock("../../lib/gameRoom/useGameRoom", () => ({
  useGameRoom: () => useGameRoomMock(),
}));

vi.mock("../../../components/ClientOnly", () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

// next-themes is mocked so no theme provider is needed in the test DOM.
vi.mock("next-themes", () => ({
  useTheme: () => ({
    theme: "light",
    resolvedTheme: "light",
    setTheme: vi.fn(),
  }),
}));

const human: Player = { id: 1, name: "Tim", position: "G" };
const bronBot: Player = { id: 2, name: "BronBot", position: "C", isCpu: true };

function makeRoomState(overrides: Partial<GameRoomState> = {}): GameRoomState {
  return {
    roomId: "ROOM1",
    players: [human, bronBot],
    moves: [],
    currentPlayerIndex: 0,
    gameStarted: true,
    gameCompleted: false,
    startingPlayer: { id: 99, name: "Michael Jordan", position: "SG" },
    connections: [],
    friendsOnly: false,
    seasonYearMin: 2019,
    seasonYearMax: 2024,
    ...overrides,
  };
}

function roomHook(overrides: Record<string, unknown> = {}) {
  return {
    activePlayer: human,
    timeRemaining: 25,
    turnSeconds: 25,
    winner: null,
    winReason: "",
    roomState: makeRoomState(),
    gameMessage: "",
    isConnected: true,
    playerToken: "token",
    myPlayerId: 1,
    isMyTurn: true,
    isCpuOpponent: true,
    cpuThinking: false,
    handleSubmitMove: vi
      .fn()
      .mockResolvedValue({ success: true, message: "Move submitted" }),
    handleLeaveRoom: vi.fn(),
    setGameMessage: vi.fn(),
    ...overrides,
  };
}

function mountRoom() {
  useSocketMock.mockReturnValue({ socket: {}, isConnected: true });
  useGameRoomMock.mockReturnValue(roomHook());
}

describe("Room links", () => {
  it("encodes the player name in the room href", () => {
    expect(buildRoomHref("ROOM1", "A&B Hoops")).toBe(
      "/room/ROOM1?playerName=A%26B%20Hoops",
    );
  });

  it("builds an invite url without a player name", () => {
    expect(buildInviteUrl("https://hoopnerd.test", "ROOM1")).toBe(
      "https://hoopnerd.test/room/ROOM1",
    );
  });
});

describe("Room page without a player name", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    searchParamsState.playerName = null;
    mountRoom();
  });

  afterEach(() => {
    searchParamsState.playerName = "Tim";
  });

  it("asks for a name instead of joining as a placeholder", () => {
    render(<Room />);

    expect(screen.getByRole("heading", { name: /join room room1/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Join Room" })).toBeDisabled();
    expect(useGameRoomMock).not.toHaveBeenCalled();
  });

  it("prefills the saved name and joins with it", () => {
    localStorage.setItem("hoopnerd_player_name", "Duncan");
    render(<Room />);

    expect(screen.getByLabelText("Your name")).toHaveValue("Duncan");
    fireEvent.click(screen.getByRole("button", { name: "Join Room" }));

    expect(routerMock.replace).toHaveBeenCalledWith("/room/ROOM1?playerName=Duncan");
  });

  it("remembers a newly typed name", () => {
    render(<Room />);

    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "  Manu " } });
    fireEvent.click(screen.getByRole("button", { name: "Join Room" }));

    expect(routerMock.replace).toHaveBeenCalledWith("/room/ROOM1?playerName=Manu");
    expect(localStorage.getItem("hoopnerd_player_name")).toBe("Manu");
  });
});

describe("Room page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows connecting state before socket is available", () => {
    useSocketMock.mockReturnValue({ socket: null, isConnected: false });
    useGameRoomMock.mockReturnValue(roomHook());
    render(<Room />);
    expect(screen.getByText(/connecting/i)).toBeInTheDocument();
    expect(screen.getByText(/preparing your session/i)).toBeInTheDocument();
  });

  it("shows the joining state until roomState arrives", () => {
    useSocketMock.mockReturnValue({ socket: {}, isConnected: true });
    useGameRoomMock.mockReturnValue(roomHook({ roomState: null }));
    render(<Room />);
    expect(screen.getByText(/joining room/i)).toBeInTheDocument();
    expect(screen.getByText(/loading room details/i)).toBeInTheDocument();
  });
});
describe("Room page game board", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mountRoom();
  });

  it("renders the turn banner, chain, roster and move form", () => {
    render(<Room />);

    expect(screen.getByText("Player Chain")).toBeInTheDocument();
    expect(screen.getByText("Players in Room")).toBeInTheDocument();
    expect(screen.getByText("Tim")).toBeInTheDocument();
    expect(screen.getByText("BronBot")).toBeInTheDocument();
    expect(screen.getByText("Your turn")).toBeInTheDocument();
  });

  it("puts the player search in focus on your turn", () => {
    render(<Room />);
    expect(
      screen.getByRole("combobox", { name: /search players/i }),
    ).toHaveFocus();
  });

  it("surfaces rejected moves as an alert", () => {
    useGameRoomMock.mockReturnValue(
      roomHook({ gameMessage: "Invalid connection" }),
    );
    render(<Room />);
    expect(screen.getByRole("alert")).toHaveTextContent("Invalid connection");
  });

  it("surfaces turn messages as a status", () => {
    useGameRoomMock.mockReturnValue(
      roomHook({ gameMessage: "It is your turn" }),
    );
    render(<Room />);
    // Rendered twice: once in the screen-reader live region at the top of
    // the page, once in the visible info FeedbackBanner.
    expect(screen.getAllByText("It is your turn")).toHaveLength(2);
  });

  it("waits on the opponent when it is not my turn", () => {
    useGameRoomMock.mockReturnValue(
      roomHook({ isMyTurn: false, activePlayer: bronBot }),
    );
    render(<Room />);
    expect(screen.getByText("Waiting for BronBot's move...")).toBeInTheDocument();
  });

  it("shows the CPU thinking state", () => {
    useGameRoomMock.mockReturnValue(
      roomHook({ isMyTurn: false, activePlayer: bronBot, cpuThinking: true }),
    );
    render(<Room />);
    expect(screen.getByText(/cpu is thinking/i)).toBeInTheDocument();
  });

  it("invites more players while a multiplayer room has not started", () => {
    useGameRoomMock.mockReturnValue(
      roomHook({
        isCpuOpponent: false,
        roomState: makeRoomState({ gameStarted: false }),
      }),
    );
    render(<Room />);
    expect(screen.getByText(/waiting for more players/i)).toBeInTheDocument();
    expect(
      screen.getByText(/copy the invite link/i),
    ).toBeInTheDocument();
  });

  it("renders each move as a chain tile once moves exist", () => {
    useGameRoomMock.mockReturnValue(
      roomHook({
        roomState: makeRoomState({
          moves: [{ playerId: 1, playerName: "Tim", position: "SG" }],
          connections: [
            {
              fromPlayer: { id: 99, name: "Michael Jordan", position: "SG" },
              toPlayer: human,
              teamName: "Bulls",
              seasonYear: 1996,
            },
          ],
        }),
      }),
    );
    render(<Room />);
    expect(screen.getAllByText("Tim").length).toBeGreaterThan(0);
    expect(screen.getByText(/Bulls · 1996/i)).toBeInTheDocument();
  });

  it("celebrates the winner", () => {
    useGameRoomMock.mockReturnValue(
      roomHook({ winner: bronBot, winReason: "Longest chain" }),
    );
    render(<Room />);
    expect(screen.getByText("BronBot Wins!")).toBeInTheDocument();
    expect(screen.getByText("Longest chain")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /back to lobby/i }),
    ).toBeInTheDocument();
  });

  it("starts a fresh CPU game with the same seasons from the game-over screen", async () => {
    const socket = {};
    const handleLeaveRoom = vi.fn();
    useSocketMock.mockReturnValue({ socket, isConnected: true });
    useGameRoomMock.mockReturnValue(
      roomHook({ winner: bronBot, winReason: "Opponent timed out.", handleLeaveRoom }),
    );
    createCpuGameMock.mockResolvedValue({
      success: true,
      message: "ok",
      roomId: "CPU2",
      playerToken: "token-2",
      playerId: 1,
    });
    render(<Room />);

    fireEvent.click(screen.getByRole("button", { name: "Play CPU Again" }));

    await waitFor(() =>
      expect(routerMock.push).toHaveBeenCalledWith(buildRoomHref("CPU2", "Tim")),
    );
    expect(createCpuGameMock).toHaveBeenCalledWith(socket, {
      playerName: "Tim",
      difficulty: "easy",
      seasonYearMin: 2019,
      seasonYearMax: 2024,
    });
    expect(handleLeaveRoom).toHaveBeenCalledTimes(1);
  });

  it("stays on the game-over screen when the new CPU game fails to start", async () => {
    const handleLeaveRoom = vi.fn();
    useSocketMock.mockReturnValue({ socket: {}, isConnected: true });
    useGameRoomMock.mockReturnValue(
      roomHook({ winner: bronBot, winReason: "Opponent timed out.", handleLeaveRoom }),
    );
    createCpuGameMock.mockResolvedValue({ success: false, message: "busy" });
    render(<Room />);

    fireEvent.click(screen.getByRole("button", { name: "Play CPU Again" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't start a new game. Try again.",
    );
    expect(handleLeaveRoom).not.toHaveBeenCalled();
    expect(routerMock.push).not.toHaveBeenCalled();
  });

  it("only offers Play CPU Again in CPU games", () => {
    useGameRoomMock.mockReturnValue(
      roomHook({ winner: human, winReason: "Opponent left.", isCpuOpponent: false }),
    );
    render(<Room />);

    expect(screen.queryByRole("button", { name: "Play CPU Again" })).toBeNull();
  });

  describe("multiplayer rematch", () => {
    const tony: Player = { id: 2, name: "Tony", position: "PG" };
    const finishedRoom = (rematchReadyIds: number[], players = [human, tony]) =>
      makeRoomState({ players, gameCompleted: true, rematchReadyIds });

    const mountGameOver = (roomState: GameRoomState, handleRequestRematch = vi.fn()) => {
      useGameRoomMock.mockReturnValue(
        roomHook({
          winner: human,
          winReason: "Opponent timed out.",
          isCpuOpponent: false,
          roomState,
          handleRequestRematch,
        }),
      );
      render(<Room />);
      return handleRequestRematch;
    };

    it("asks the server for a rematch", () => {
      const handleRequestRematch = mountGameOver(finishedRoom([]));

      fireEvent.click(screen.getByRole("button", { name: "Rematch" }));

      expect(handleRequestRematch).toHaveBeenCalledTimes(1);
    });

    it("shows who is ready and waits for the rest", () => {
      mountGameOver(finishedRoom([1]));

      expect(screen.getByRole("button", { name: "Waiting for Tony" })).toBeDisabled();
      const status = screen.getByRole("list", { name: "Rematch status" });
      expect(status).toHaveTextContent("You, ready");
      expect(status).toHaveTextContent("Tony, not ready yet");
    });

    it("shows when the opponent wants a rematch", () => {
      mountGameOver(finishedRoom([2]));

      expect(screen.getByRole("button", { name: "Rematch" })).toBeEnabled();
      expect(screen.getByRole("list", { name: "Rematch status" })).toHaveTextContent(
        "Tony, ready",
      );
    });

    it("disables rematch once the opponent has left", () => {
      mountGameOver(finishedRoom([], [human]));

      expect(screen.getByRole("button", { name: "Opponent left" })).toBeDisabled();
      expect(screen.queryByRole("list", { name: "Rematch status" })).toBeNull();
    });
  });

  it("shows the chain the players built on the game-over screen", () => {
    useGameRoomMock.mockReturnValue(
      roomHook({
        winner: bronBot,
        winReason: "Opponent timed out.",
        roomState: makeRoomState({
          gameCompleted: true,
          connections: [
            {
              fromPlayer: { id: 99, name: "Michael Jordan", position: "SG" },
              toPlayer: { id: 7, name: "Scottie Pippen", position: "SF" },
              teamName: "Bulls",
              seasonYear: 1996,
            },
          ],
        }),
      }),
    );
    render(<Room />);

    const chain = screen.getByRole("region", { name: /the chain · 1 link/i });
    expect(chain).toHaveTextContent("Michael Jordan");
    expect(chain).toHaveTextContent("Scottie Pippen");
    expect(chain).toHaveTextContent(/Bulls · 1996/i);
  });

  it("exposes the room shell with a copyable code", () => {
    render(<Room />);
    expect(
      screen.getByRole("button", { name: /leave room and return to lobby/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: /room code room1/i }),
    ).toHaveTextContent("ROOM1");
  });

  it("copies a shareable invite link", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    render(<Room />);

    fireEvent.click(screen.getByRole("button", { name: "Copy invite link" }));

    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/room/ROOM1`),
    );
    expect(
      await screen.findByRole("button", { name: "Invite link copied" }),
    ).toBeInTheDocument();
  });

  it("tells the player when the invite link could not be copied", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("denied"));
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    render(<Room />);

    fireEvent.click(screen.getByRole("button", { name: "Copy invite link" }));

    expect(
      await screen.findByRole("button", { name: /couldn't copy the invite link/i }),
    ).toHaveTextContent("Couldn't copy");
    expect(screen.getAllByRole("status").map((el) => el.textContent)).toContain(
      "Couldn't copy the invite link. Share the room code instead.",
    );
  });
});


