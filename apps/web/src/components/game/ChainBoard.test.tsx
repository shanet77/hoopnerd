import React from "react";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { Player, PlayerConnection } from "@repo/types";
import { ChainBoard } from "./ChainBoard";

const player = (id: number, name: string): Player => ({
  id,
  name,
  position: "SG",
});

const bullsConnection: PlayerConnection = {
  fromPlayer: player(1, "Michael Jordan"),
  toPlayer: player(2, "Scottie Pippen"),
  teamName: "Bulls",
  seasonYear: 1996,
};

const renderChain = (connections: PlayerConnection[]) =>
  render(
    <ChainBoard
      startingPlayer={player(1, "Michael Jordan")}
      connections={connections}
    />,
  );

describe("ChainBoard team accents", () => {
  it("colors the caption swatch and connector arrow with the team color", () => {
    const { container } = renderChain([bullsConnection]);

    const caption = screen.getByText("Bulls · 1996");
    expect(caption.getAttribute("style")).toBeNull();
    expect(caption.querySelector("span")).toHaveStyle({
      backgroundColor: "#ce1141",
    });

    const arrow = container.querySelector("svg");
    expect(arrow).toHaveStyle({ color: "#ce1141" });
  });

  it("falls back to the neutral arrow when a connection has no team", () => {
    const { container } = renderChain([
      { ...bullsConnection, teamName: undefined, seasonYear: undefined },
    ]);

    expect(container.querySelector("svg")?.getAttribute("style")).toBeNull();
  });
});

describe("ChainBoard tile labels", () => {
  it("labels only the start tile before any connection is made", () => {
    renderChain([]);

    expect(screen.getByText("Start")).toBeInTheDocument();
    expect(screen.queryByText("Connect from")).not.toBeInTheDocument();
  });

  it("labels the tile the next move must connect from", () => {
    renderChain([bullsConnection]);

    expect(screen.getByText("Connect from").parentElement).toHaveTextContent(
      "Scottie Pippen",
    );
  });
});

const longChain = (length: number): PlayerConnection[] =>
  Array.from({ length }, (_, index) => ({
    fromPlayer: player(index + 1, `Player ${index + 1}`),
    toPlayer: player(index + 2, `Player ${index + 2}`),
    teamName: "Bulls",
    seasonYear: 1990 + index,
  }));

const visibleNames = () =>
  screen
    .getAllByRole("listitem")
    .filter((item) => !item.classList.contains("hidden"))
    .flatMap((item) => Array.from(item.querySelectorAll(".font-title")))
    .map((node) => node.textContent);

describe("ChainBoard collapsing", () => {
  it("shows every link when no visible tail is given", () => {
    renderChain(longChain(6));

    expect(visibleNames()).toHaveLength(7);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("keeps the start tile and the latest links while collapsing the middle", () => {
    render(
      <ChainBoard
        startingPlayer={player(1, "Player 1")}
        connections={longChain(6)}
        visibleTail={2}
      />,
    );

    expect(visibleNames()).toEqual(["Player 1", "Player 6", "Player 7"]);
    expect(
      screen.getByRole("button", { name: /4 earlier links/ }),
    ).toHaveAttribute("aria-expanded", "false");
  });

  it("does not collapse when only one link would be hidden", () => {
    render(
      <ChainBoard
        startingPlayer={player(1, "Player 1")}
        connections={longChain(3)}
        visibleTail={2}
      />,
    );

    expect(visibleNames()).toHaveLength(4);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("expands on demand and re-collapses when a new link arrives", () => {
    const { rerender } = render(
      <ChainBoard
        startingPlayer={player(1, "Player 1")}
        connections={longChain(6)}
        visibleTail={2}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /earlier links/ }));
    expect(visibleNames()).toHaveLength(7);
    expect(
      screen.getByRole("button", { name: /Hide earlier links/ }),
    ).toHaveAttribute("aria-expanded", "true");

    rerender(
      <ChainBoard
        startingPlayer={player(1, "Player 1")}
        connections={longChain(7)}
        visibleTail={2}
      />,
    );
    expect(visibleNames()).toEqual(["Player 1", "Player 7", "Player 8"]);
  });
});
