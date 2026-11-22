import { describe, expect, it } from "vitest";
import { describeLowTime } from "./GameStatusBanner";

describe("describeLowTime", () => {
  it("stays quiet while there is plenty of time", () => {
    expect(describeLowTime(11, true)).toBe("");
  });

  it("warns once ten seconds remain", () => {
    expect(describeLowTime(10, true)).toBe("10 seconds left");
    expect(describeLowTime(6, true)).toBe("10 seconds left");
  });

  it("warns again once five seconds remain", () => {
    expect(describeLowTime(5, true)).toBe("5 seconds left");
    expect(describeLowTime(1, true)).toBe("5 seconds left");
  });

  it("stays quiet during an opponent's turn", () => {
    expect(describeLowTime(5, false)).toBe("");
  });
});
