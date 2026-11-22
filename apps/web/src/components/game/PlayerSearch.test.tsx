import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { PlayerSearchResult } from "@repo/types";
import { PlayerSearch, describeResultCount, formatCareerSpan } from "./PlayerSearch";

const results: PlayerSearchResult[] = [
  { id: 1, name: "Scottie Pippen", position: "SF", firstSeasonYear: 1988, lastSeasonYear: 2004 },
  { id: 2, name: "Scott Williams", position: "PF", firstSeasonYear: 1991, lastSeasonYear: 2005 },
] as PlayerSearchResult[];

const renderSearch = (onPick = vi.fn().mockResolvedValue(true)) => {
  render(
    <PlayerSearch
      apiHost="http://api.test"
      onPick={onPick}
      searchFilter={{ usedPlayerIds: [] }}
    />,
  );
  return onPick;
};

const typeQuery = async (query: string) => {
  const combobox = screen.getByRole("combobox", { name: "Search Players" });
  fireEvent.change(combobox, { target: { value: query } });
  await screen.findAllByRole("option");
  return combobox;
};

describe("formatCareerSpan", () => {
  it("formats the first and last season regardless of order", () => {
    expect(formatCareerSpan(1977, 1986)).toBe("1977–1986");
  });

  it("formats a single season as one year", () => {
    expect(formatCareerSpan(2007, 2007)).toBe("2007");
  });

  it("returns an empty string without seasons", () => {
    expect(formatCareerSpan(null, null)).toBe("");
  });
});

describe("describeResultCount", () => {
  it("stays silent until a search is running", () => {
    expect(describeResultCount("s", 0)).toBe("");
  });

  it("announces empty, single, and plural results", () => {
    expect(describeResultCount("sc", 0)).toBe("No players found");
    expect(describeResultCount("sc", 1)).toBe("1 player found");
    expect(describeResultCount("sc", 2)).toBe("2 players found");
  });
});

describe("PlayerSearch combobox", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ json: () => Promise.resolve(results) }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("labels the search field and links it to the results", async () => {
    renderSearch();
    const combobox = screen.getByRole("combobox", { name: "Search Players" });
    expect(combobox).toHaveAttribute("aria-expanded", "false");

    await typeQuery("sc");

    const listbox = screen.getByRole("listbox", { name: "Player search results" });
    expect(combobox).toHaveAttribute("aria-expanded", "true");
    expect(combobox).toHaveAttribute("aria-controls", listbox.id);
    expect(screen.getByRole("status")).toHaveTextContent("2 players found");
  });

  it("tracks the highlighted option with aria-activedescendant", async () => {
    renderSearch();
    const combobox = await typeQuery("sc");

    fireEvent.keyDown(combobox, { key: "ArrowDown" });
    fireEvent.keyDown(combobox, { key: "ArrowDown" });

    const options = screen.getAllByRole("option");
    expect(combobox).toHaveAttribute("aria-activedescendant", options[1]!.id);
    expect(options[1]).toHaveAttribute("aria-selected", "true");
    expect(options[0]).toHaveAttribute("aria-selected", "false");
  });

  it("focuses the search as soon as it appears", () => {
    renderSearch();

    expect(screen.getByRole("combobox", { name: "Search Players" })).toHaveFocus();
  });

  it("plays the highlighted option with Enter", async () => {
    const onPick = renderSearch();
    const combobox = await typeQuery("sc");

    fireEvent.keyDown(combobox, { key: "ArrowDown" });
    fireEvent.keyDown(combobox, { key: "ArrowDown" });
    fireEvent.keyDown(combobox, { key: "Enter" });

    expect(onPick).toHaveBeenCalledWith(results[1]);
  });

  it("plays the top match with Enter when nothing is highlighted", async () => {
    const onPick = renderSearch();
    const combobox = await typeQuery("sc");

    fireEvent.keyDown(combobox, { key: "Enter" });

    expect(onPick).toHaveBeenCalledWith(results[0]);
  });

  it("plays an option on click and clears the search once accepted", async () => {
    const onPick = renderSearch();
    const combobox = await typeQuery("sc");

    fireEvent.click(screen.getByRole("option", { name: /scott williams/i }));

    expect(onPick).toHaveBeenCalledWith(results[1]);
    await waitFor(() => expect(combobox).toHaveValue(""));
  });

  it("keeps the search so another player can be tried after a rejection", async () => {
    const onPick = renderSearch(vi.fn().mockResolvedValue(false));
    const combobox = await typeQuery("sc");

    fireEvent.keyDown(combobox, { key: "Enter" });

    await waitFor(() => expect(onPick).toHaveBeenCalledTimes(1));
    expect(combobox).toHaveValue("sc");
    expect(screen.getAllByRole("option")).toHaveLength(2);
  });

  it("ignores further picks while one is being played", async () => {
    const onPick = renderSearch(vi.fn().mockReturnValue(new Promise(() => undefined)));
    const combobox = await typeQuery("sc");

    fireEvent.keyDown(combobox, { key: "Enter" });
    fireEvent.click(screen.getByRole("option", { name: /scott williams/i }));

    expect(onPick).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toHaveTextContent("Playing Scottie Pippen…");
  });
});
