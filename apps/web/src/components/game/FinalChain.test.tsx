import React from "react";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import type { PlayerConnection } from "@repo/types";
import { FinalChain } from "./FinalChain";

const duncan = { id: 1, name: "Tim Duncan", position: "PF" };
const parker = { id: 2, name: "Tony Parker", position: "PG" };
const ginobili = { id: 3, name: "Manu Ginobili", position: "SG" };

const connections: PlayerConnection[] = [
  { fromPlayer: duncan, toPlayer: parker, teamName: "Spurs", seasonYear: 2003 },
  { fromPlayer: parker, toPlayer: ginobili, teamName: "Spurs", seasonYear: 2005 },
];

describe("FinalChain", () => {
  it("shows every link of the finished chain without collapsing", () => {
    render(<FinalChain startingPlayer={duncan} connections={connections} />);

    const chain = screen.getByRole("region", { name: "Chain" });
    expect(chain).toHaveTextContent("Tim Duncan");
    expect(chain).toHaveTextContent("Tony Parker");
    expect(chain).toHaveTextContent("Manu Ginobili");
    expect(screen.queryByRole("button", { name: /earlier links/i })).toBeNull();
  });

  it("renders nothing before a starting player exists", () => {
    const { container } = render(
      <FinalChain startingPlayer={null} connections={[]} />,
    );

    expect(container).toBeEmptyDOMElement();
  });
});
