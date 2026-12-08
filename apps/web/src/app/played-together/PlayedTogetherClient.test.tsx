import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { PlayerSearchResult } from "@repo/types";
import PlayedTogetherClient from "./PlayedTogetherClient";
import type { CheckTeammates } from "../lib/teammateCheck";

vi.mock("../../components/ThemeToggle", () => ({
  ThemeToggle: () => null,
}));

const curry: PlayerSearchResult = {
  id: 1,
  name: "Stephen Curry",
  position: "G",
  firstSeasonYear: 2010,
  lastSeasonYear: 2027,
};

const durant: PlayerSearchResult = {
  id: 2,
  name: "Kevin Durant",
  position: "F",
  firstSeasonYear: 2008,
  lastSeasonYear: 2027,
};

const warriors = {
  id: 10,
  abbreviation: "GSW",
  name: "Warriors",
  city: "Golden State",
  slug: "golden-state-warriors",
};

const pick = async (label: string, player: PlayerSearchResult) => {
  vi.mocked(fetch).mockResolvedValueOnce({
    json: () => Promise.resolve([player]),
  } as Response);
  fireEvent.change(screen.getByRole("combobox", { name: label }), {
    target: { value: player.name },
  });
  fireEvent.click(await screen.findByRole("option", { name: /./ }));
  await screen.findAllByRole("button", { name: `Clear ${player.name}` });
};

const renderClient = (checkTeammates: CheckTeammates) =>
  render(
    <PlayedTogetherClient
      apiHost="http://api.test"
      checkTeammates={checkTeammates}
    />,
  );

describe("PlayedTogetherClient", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps the check disabled until two players are picked", async () => {
    renderClient(vi.fn());

    const button = screen.getByRole("button", { name: "Check" });
    expect(button).toBeDisabled();

    await pick("Search first player", curry);
    expect(button).toBeDisabled();

    await pick("Search second player", durant);
    expect(button).toBeEnabled();
  });

  it("shows a yes verdict with the shared team-seasons", async () => {
    const checkTeammates = vi.fn<CheckTeammates>().mockResolvedValue({
      playedTogether: true,
      shared: [{ seasonYear: 2019, seasonLabel: "2018-19", team: warriors }],
    });
    renderClient(checkTeammates);

    await pick("Search first player", curry);
    await pick("Search second player", durant);
    fireEvent.click(screen.getByRole("button", { name: "Check" }));

    expect(await screen.findByText("Yes")).toBeInTheDocument();
    expect(
      screen.getByText("Stephen Curry and Kevin Durant played together."),
    ).toBeInTheDocument();
    expect(screen.getByText("Golden State Warriors", { exact: false }))
      .toBeInTheDocument();
    expect(checkTeammates).toHaveBeenCalledWith(1, 2);
  });

  it("shows a no verdict when the players never shared a roster", async () => {
    renderClient(
      vi.fn<CheckTeammates>().mockResolvedValue({
        playedTogether: false,
        shared: [],
      }),
    );

    await pick("Search first player", curry);
    await pick("Search second player", durant);
    fireEvent.click(screen.getByRole("button", { name: "Check" }));

    expect(await screen.findByText("No")).toBeInTheDocument();
  });

  it("clears the verdict when a player changes", async () => {
    renderClient(
      vi.fn<CheckTeammates>().mockResolvedValue({
        playedTogether: false,
        shared: [],
      }),
    );

    await pick("Search first player", curry);
    await pick("Search second player", durant);
    fireEvent.click(screen.getByRole("button", { name: "Check" }));
    await screen.findByText("No");

    fireEvent.click(screen.getByRole("button", { name: "Clear Kevin Durant" }));

    expect(screen.queryByText("No")).not.toBeInTheDocument();
  });

  it("refuses to compare a player with themselves", async () => {
    renderClient(vi.fn());

    await pick("Search first player", curry);
    await pick("Search second player", curry);

    expect(screen.getByText("Pick two different players.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Check" })).toBeDisabled();
  });

  it("reports a failed check", async () => {
    renderClient(vi.fn<CheckTeammates>().mockRejectedValue(new Error("down")));
    vi.spyOn(console, "error").mockImplementation(() => {});

    await pick("Search first player", curry);
    await pick("Search second player", durant);
    fireEvent.click(screen.getByRole("button", { name: "Check" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't check those players. Try again.",
    );
  });
});
