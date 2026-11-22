import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { Player } from "@repo/types";
import { SoloPuzzleStatusCard } from "./SoloPuzzleStatusCard";
import { SoloModePicker } from "./SoloModePicker";
import { SoloEndScreen } from "./SoloEndScreen";
import { SoloDailyDoneCard } from "./SoloDailyDoneCard";

const start: Player = { id: 1, name: "LeBron James", position: "F" };
const target: Player = { id: 2, name: "Manu Ginobili", position: "G" };

describe("SoloPuzzleStatusCard", () => {
  it("shows the target and remaining moves", () => {
    render(
      <SoloPuzzleStatusCard
        startPlayer={start}
        targetPlayer={target}
        movesUsed={2}
        maxMoves={5}
        onEndRun={() => {}}
      />,
    );

    expect(screen.getByText(/LeBron James/)).toBeInTheDocument();
    expect(screen.getByText(/Manu Ginobili/)).toBeInTheDocument();
    expect(screen.getByLabelText("3 moves remaining")).toBeInTheDocument();
    expect(screen.getByText("Used 2/5")).toBeInTheDocument();
  });

  it("uses singular copy when one move remains", () => {
    render(
      <SoloPuzzleStatusCard
        startPlayer={start}
        targetPlayer={target}
        movesUsed={4}
        maxMoves={5}
        onEndRun={() => {}}
      />,
    );

    expect(screen.getByText("move left")).toBeInTheDocument();
  });

  it("calls onEndRun after confirming give up", () => {
    const onEndRun = vi.fn();
    render(
      <SoloPuzzleStatusCard
        startPlayer={start}
        targetPlayer={target}
        movesUsed={0}
        maxMoves={5}
        onEndRun={onEndRun}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Give Up" }));
    expect(onEndRun).not.toHaveBeenCalled();

    fireEvent.click(
      screen.getByRole("button", { name: "Tap again to give up" }),
    );
    expect(onEndRun).toHaveBeenCalledTimes(1);
  });
});

describe("SoloModePicker", () => {
  it("switches modes", () => {
    const onModeChange = vi.fn();
    render(
      <SoloModePicker
        mode="streak"
        maxMoves={5}
        onModeChange={onModeChange}
        onMaxMovesChange={() => {}}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Puzzle" }));
    expect(onModeChange).toHaveBeenCalledWith("puzzle");
  });

  it("offers a daily mode", () => {
    const onModeChange = vi.fn();
    render(
      <SoloModePicker
        mode="daily"
        maxMoves={5}
        onModeChange={onModeChange}
        onMaxMovesChange={() => {}}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Daily" }));
    expect(onModeChange).toHaveBeenCalledWith("daily");
    expect(
      screen.queryByRole("button", { name: "≤5" }),
    ).not.toBeInTheDocument();
  });

  it("shows move limits only in puzzle mode", () => {
    const onMaxMovesChange = vi.fn();
    render(
      <SoloModePicker
        mode="puzzle"
        maxMoves={5}
        onModeChange={() => {}}
        onMaxMovesChange={onMaxMovesChange}
      />,
    );

    expect(screen.getByRole("button", { name: "≤3" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    fireEvent.click(screen.getByRole("button", { name: "≤7" }));
    expect(onMaxMovesChange).toHaveBeenCalledWith(7);
  });

  it("disables controls when requested", () => {
    render(
      <SoloModePicker
        mode="puzzle"
        maxMoves={5}
        disabled
        onModeChange={() => {}}
        onMaxMovesChange={() => {}}
      />,
    );

    expect(screen.getByRole("button", { name: "Streak" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "≤5" })).toBeDisabled();
  });
});

describe("SoloEndScreen", () => {
  const baseInfo = {
    streak: 2,
    isNewBest: false,
    message: "",
  };

  it("renders the share slot above the actions", () => {
    render(
      <SoloEndScreen
        endInfo={{ ...baseInfo, endReason: "solved", solved: true }}
        personalBest={0}
        isDaily
        share={<button type="button">Share Result</button>}
        onNewRun={() => {}}
        onLeave={() => {}}
      />,
    );

    const buttons = screen.getAllByRole("button").map((b) => b.textContent);
    expect(buttons).toEqual(["Share Result", "Back to Lobby"]);
  });

  it("shows the player's chain above the share and actions", () => {
    render(
      <SoloEndScreen
        endInfo={{ ...baseInfo, endReason: "invalid" }}
        personalBest={4}
        share={<button type="button">Share Result</button>}
        chain={<section aria-label="Your chain">LeBron James</section>}
        onNewRun={() => {}}
        onLeave={() => {}}
      />,
    );

    const chain = screen.getByRole("region", { name: "Your chain" });
    const share = screen.getByRole("button", { name: "Share Result" });
    expect(
      chain.compareDocumentPosition(share) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("celebrates a solved puzzle and reveals the solution", () => {
    render(
      <SoloEndScreen
        endInfo={{
          ...baseInfo,
          endReason: "solved",
          solved: true,
          solution: [start, target],
        }}
        personalBest={0}
        isPuzzle
        onNewRun={() => {}}
        onLeave={() => {}}
      />,
    );

    expect(screen.getByText("Solved in 2 moves!")).toBeInTheDocument();
    expect(
      screen.getByText(/LeBron James → Manu Ginobili/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Personal best/)).not.toBeInTheDocument();
  });

  it("explains running out of moves", () => {
    render(
      <SoloEndScreen
        endInfo={{
          ...baseInfo,
          streak: 5,
          endReason: "out_of_moves",
          solved: false,
        }}
        personalBest={0}
        isPuzzle
        onNewRun={() => {}}
        onLeave={() => {}}
      />,
    );

    expect(screen.getByText("Out of Moves")).toBeInTheDocument();
    expect(
      screen.getByText("Ran out of moves before reaching the target."),
    ).toBeInTheDocument();
  });

  it("keeps streak personal-best copy for streak runs", () => {
    render(
      <SoloEndScreen
        endInfo={{ ...baseInfo, endReason: "stuck" }}
        personalBest={9}
        onNewRun={() => {}}
        onLeave={() => {}}
      />,
    );

    expect(screen.getByText("2-Player Streak")).toBeInTheDocument();
    expect(screen.getByText("Personal best: 9")).toBeInTheDocument();
  });

  it("celebrates a solved daily and hides play again", () => {
    render(
      <SoloEndScreen
        endInfo={{ ...baseInfo, endReason: "solved", solved: true }}
        personalBest={0}
        isDaily
        onNewRun={() => {}}
        onLeave={() => {}}
      />,
    );

    expect(screen.getByText("Solved!")).toBeInTheDocument();
    expect(screen.getByText("You solved today's puzzle.")).toBeInTheDocument();
    expect(
      screen.getByText("Come back tomorrow for a new puzzle."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Play Again" }),
    ).not.toBeInTheDocument();
  });

  it("explains a failed daily", () => {
    render(
      <SoloEndScreen
        endInfo={{ ...baseInfo, endReason: "out_of_moves", solved: false }}
        personalBest={0}
        isDaily
        onNewRun={() => {}}
        onLeave={() => {}}
      />,
    );

    expect(screen.getByText("Puzzle Over")).toBeInTheDocument();
    expect(
      screen.getByText("Ran out of moves before reaching the target."),
    ).toBeInTheDocument();
  });
});

describe("SoloDailyDoneCard", () => {
  it("renders the share slot when provided", () => {
    render(
      <SoloDailyDoneCard
        result={{ puzzleDate: "2026-01-01", solved: true, movesUsed: 3 }}
        share={<button type="button">Share Result</button>}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Share Result" }),
    ).toBeInTheDocument();
  });

  it("reports a solved daily", () => {
    render(
      <SoloDailyDoneCard
        result={{ puzzleDate: "2026-01-01", solved: true, movesUsed: 3 }}
      />,
    );

    expect(screen.getByText("You solved today's puzzle!")).toBeInTheDocument();
    expect(screen.getByText("Solved in 3 moves.")).toBeInTheDocument();
  });

  it("reports an unsolved daily", () => {
    render(
      <SoloDailyDoneCard
        result={{ puzzleDate: "2026-01-01", solved: false, movesUsed: 5 }}
      />,
    );

    expect(screen.getByText("You played today's puzzle")).toBeInTheDocument();
    expect(
      screen.getByText("You ran out of moves before reaching the target."),
    ).toBeInTheDocument();
  });
});
