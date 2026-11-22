import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import Web from "./page";

const {
  pushMock,
  trackEventMock,
  setPlayerSessionMock,
  createRoomMock,
  joinMatchmakingMock,
  createCpuGameMock,
  connectMock,
  loadLobbyDataMock,
} = vi.hoisted(() => ({
  pushMock: vi.fn(),
  trackEventMock: vi.fn(),
  setPlayerSessionMock: vi.fn(),
  createRoomMock: vi.fn(),
  joinMatchmakingMock: vi.fn(),
  createCpuGameMock: vi.fn(),
  connectMock: vi.fn(),
  loadLobbyDataMock: vi.fn(),
}));

vi.mock("./lib/serverApi", () => ({
  loadLobbyData: () => loadLobbyDataMock(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
}));

vi.mock("./lib/analytics", () => ({
  trackEvent: (...args: any[]) => trackEventMock(...args),
}));

vi.mock("./lib/playerSession", () => ({
  getPlayerName: () => "",
  setPlayerName: vi.fn(),
  setPlayerSession: (...args: any[]) => setPlayerSessionMock(...args),
}));

vi.mock("./lib/socket", () => ({
  SocketProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useSocket: () => ({
    socket: null,
    isConnected: false,
    connect: () => connectMock(),
  }),
  createRoom: (...args: any[]) => createRoomMock(...args),
  joinMatchmaking: (...args: any[]) => joinMatchmakingMock(...args),
  createCpuGame: (...args: any[]) => createCpuGameMock(...args),
}));

vi.mock("./lib/useAvailableSeasons", () => ({
  useAvailableSeasons: () => ({
    seasons: [],
    minYear: 1950,
    maxYear: 2026,
    loading: false,
  }),
}));

const mockStatsResponse = () => ({
  ok: true,
  json: async () => ({
    windowDays: 7,
    timezone: "America/New_York",
    updatedAt: "2026-01-01T00:00:00.000Z",
    players: [],
    teams: [],
    seasons: [],
    longestStreak: 0,
  }),
});

async function waitForStats() {
  await waitFor(() => expect(global.fetch).toHaveBeenCalled());
}

 describe("Lobby page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    connectMock.mockResolvedValue({});
    loadLobbyDataMock.mockResolvedValue({
      stats: null,
      soloLeaderboard: null,
      seasons: null,
    });
    (global as any).fetch = vi.fn().mockResolvedValue(mockStatsResponse());
  });

  it("shows primary CTAs and a name prompt", async () => {
    render(await Web());
    await waitForStats();

    expect(screen.getByRole("button", { name: /quick play/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /play vs cpu/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/your name/i)).toBeInTheDocument();
  });

  it("disables primary CTAs until a name is entered", async () => {
    render(await Web());
    await waitForStats();

    expect(screen.getByRole("button", { name: /quick play/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /play vs cpu/i })).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/your name/i), {
      target: { value: "Tim" },
    });

    expect(screen.getByRole("button", { name: /quick play/i })).toBeEnabled();
    expect(screen.getByRole("button", { name: /play vs cpu/i })).toBeEnabled();
  });

  it("joins matchmaking and routes to room on success", async () => {
    joinMatchmakingMock.mockResolvedValueOnce({
      success: true,
      message: "ok",
      roomId: "ROOM99",
      joinedExisting: true,
      playerToken: "token",
      playerId: 7,
    });

    render(await Web());
    await waitForStats();
    fireEvent.change(screen.getByLabelText(/your name/i), {
      target: { value: "Tim" },
    });
    fireEvent.click(screen.getByRole("button", { name: /quick play/i }));

    await waitFor(() => {
      expect(joinMatchmakingMock).toHaveBeenCalled();
      expect(setPlayerSessionMock).toHaveBeenCalledWith("ROOM99", "Tim", {
        token: "token",
        playerId: 7,
      });
      expect(pushMock).toHaveBeenCalledWith("/room/ROOM99?playerName=Tim");
      expect(trackEventMock).toHaveBeenCalled();
    });
  });

  it("starts a CPU game with default All Time season", async () => {
    createCpuGameMock.mockResolvedValueOnce({
      success: true,
      roomId: "CPUROOM",
      playerToken: "cpu-token",
      playerId: 2,
    });

    render(await Web());
    await waitForStats();
    fireEvent.change(screen.getByLabelText(/your name/i), {
      target: { value: "Tim" },
    });
    fireEvent.click(screen.getByRole("button", { name: /play vs cpu/i }));

    await waitFor(() => {
      expect(createCpuGameMock).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          playerName: "Tim",
          difficulty: "easy",
          seasonYearMin: undefined,
          seasonYearMax: undefined,
        }),
      );
      expect(setPlayerSessionMock).toHaveBeenCalledWith("CPUROOM", "Tim", {
        token: "cpu-token",
        playerId: 2,
      });
      expect(pushMock).toHaveBeenCalledWith(
        "/room/CPUROOM?playerName=Tim&cpuMode=true&cpuDifficulty=easy",
      );
    });
  });

  it("starts a CPU game with a selected season preset", async () => {
    createCpuGameMock.mockResolvedValueOnce({
      success: true,
      roomId: "CPU90S",
      playerToken: "cpu-token",
      playerId: 2,
    });

    render(await Web());
    await waitForStats();
    fireEvent.change(screen.getByLabelText(/your name/i), {
      target: { value: "Tim" },
    });
    fireEvent.click(screen.getByRole("button", { name: "90s" }));
    fireEvent.click(screen.getByRole("button", { name: /play vs cpu/i }));

    await waitFor(() => {
      expect(createCpuGameMock).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          playerName: "Tim",
          difficulty: "easy",
          seasonYearMin: 1990,
          seasonYearMax: 1999,
        }),
      );
      expect(pushMock).toHaveBeenCalledWith(
        expect.stringContaining("seasonYearMin=1990&seasonYearMax=1999"),
      );
    });
  });

  it("creates a friends-only room", async () => {
    createRoomMock.mockResolvedValueOnce({
      success: true,
      roomId: "FRIEND01",
    });

    render(await Web());
    await waitForStats();
    fireEvent.change(screen.getByLabelText(/your name/i), {
      target: { value: "Tim" },
    });
    fireEvent.click(screen.getByRole("button", { name: /create room/i }));

    await waitFor(() => {
      expect(createRoomMock).toHaveBeenCalledWith(expect.anything(), true);
      expect(pushMock).toHaveBeenCalledWith(
        "/room/FRIEND01?playerName=Tim&friendsOnly=true",
      );
    });
  });

  it("joins a room with a code", async () => {
    render(await Web());
    await waitForStats();
    fireEvent.change(screen.getByLabelText(/your name/i), {
      target: { value: "Tim" },
    });
    fireEvent.change(screen.getByPlaceholderText(/abc123/i), {
      target: { value: "JOIN12" },
    });
    fireEvent.click(screen.getByRole("button", { name: /join room/i }));

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/room/JOIN12?playerName=Tim");
    });
  });

  it("routes directly to each solo mode", async () => {
    render(await Web());
    await waitForStats();
    fireEvent.change(screen.getByLabelText(/your name/i), {
      target: { value: "Tim" },
    });

    fireEvent.click(screen.getByRole("button", { name: /play today's puzzle/i }));
    expect(pushMock).toHaveBeenLastCalledWith("/solo?mode=daily");

    fireEvent.click(screen.getByRole("button", { name: /play streak/i }));
    expect(pushMock).toHaveBeenLastCalledWith("/solo?mode=streak");

    fireEvent.click(
      screen.getByRole("button", { name: /play puzzle with 3 moves/i }),
    );
    expect(pushMock).toHaveBeenLastCalledWith("/solo?mode=puzzle&moves=3");
    expect(trackEventMock).toHaveBeenCalledWith("solo_mode_selected", {
      mode: "puzzle",
      max_moves: 3,
    });
  });

  it("shows today's daily result from this device", async () => {
    const { getTodayPuzzleDate } = await import("./lib/userIdentity");
    localStorage.setItem(
      "hoopnerd_daily_result",
      JSON.stringify({
        puzzleDate: getTodayPuzzleDate(),
        solved: true,
        movesUsed: 3,
      }),
    );

    render(await Web());
    await waitForStats();

    expect(await screen.findByText("Solved in 3 moves")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /view result/i })).toBeInTheDocument();
    localStorage.removeItem("hoopnerd_daily_result");
  });

  it("does not connect to the game server until a game action is taken", async () => {
    render(await Web());
    await waitForStats();
    fireEvent.change(screen.getByLabelText(/your name/i), {
      target: { value: "Tim" },
    });

    expect(connectMock).not.toHaveBeenCalled();
  });

  it("shows an error when the game server cannot be reached", async () => {
    connectMock.mockRejectedValueOnce(new Error("socket connection timed out"));

    render(await Web());
    await waitForStats();
    fireEvent.change(screen.getByLabelText(/your name/i), {
      target: { value: "Tim" },
    });
    fireEvent.click(screen.getByRole("button", { name: /quick play/i }));

    expect(
      await screen.findByText(/could not reach the game server/i),
    ).toBeInTheDocument();
    expect(joinMatchmakingMock).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /quick play/i })).toBeEnabled();
  });

  it("renders server-loaded lobby data without fetching it again in the browser", async () => {
    loadLobbyDataMock.mockResolvedValueOnce({
      stats: {
        windowDays: 7,
        timezone: "America/New_York",
        updatedAt: "2026-01-01T00:00:00.000Z",
        players: [],
        teams: [],
        seasons: [],
        longestStreak: 12,
      },
      soloLeaderboard: [],
      seasons: [2026, 1950],
    });

    render(await Web());

    expect(screen.getByText(/12 connections/i)).toBeInTheDocument();
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
