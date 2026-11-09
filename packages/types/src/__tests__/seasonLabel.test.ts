import { describe, expect, it } from "vitest";
import { formatSeasonLabel } from "..";

describe("formatSeasonLabel", () => {
  it.each([
    [2024, "2023-24"],
    [1950, "1949-50"],
    [2000, "1999-00"],
    [2001, "2000-01"],
    [2010, "2009-10"],
  ])("formats %i as %s", (seasonYear, label) => {
    expect(formatSeasonLabel(seasonYear)).toBe(label);
  });
});
