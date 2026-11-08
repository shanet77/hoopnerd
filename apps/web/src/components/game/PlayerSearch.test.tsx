import { describe, expect, it } from "vitest";
import { formatCareerSpan } from "./PlayerSearch";

describe("formatCareerSpan", () => {
  it("formats the first and last season regardless of order", () => {
    expect(formatCareerSpan([1986, 1977, 1980])).toBe("1977–1986");
  });

  it("formats a single season as one year", () => {
    expect(formatCareerSpan([2007, 2007])).toBe("2007");
  });

  it("returns an empty string without seasons", () => {
    expect(formatCareerSpan(undefined)).toBe("");
    expect(formatCareerSpan([])).toBe("");
  });
});
