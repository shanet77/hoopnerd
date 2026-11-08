import { describe, expect, it } from "vitest";
import { parseSoloRoute, soloHref } from "./soloRoute";

describe("parseSoloRoute", () => {
  it("defaults to daily with 5 moves", () => {
    expect(parseSoloRoute("")).toEqual({ mode: "daily", maxMoves: 5 });
  });

  it("reads a valid mode and move limit", () => {
    expect(parseSoloRoute("?mode=puzzle&moves=3")).toEqual({
      mode: "puzzle",
      maxMoves: 3,
    });
    expect(parseSoloRoute("?mode=streak")).toEqual({
      mode: "streak",
      maxMoves: 5,
    });
  });

  it("falls back on unknown values", () => {
    expect(parseSoloRoute("?mode=bogus&moves=99")).toEqual({
      mode: "daily",
      maxMoves: 5,
    });
  });
});

describe("soloHref", () => {
  it("includes moves only for puzzle mode", () => {
    expect(soloHref("daily")).toBe("/solo?mode=daily");
    expect(soloHref("streak", 7)).toBe("/solo?mode=streak");
    expect(soloHref("puzzle", 7)).toBe("/solo?mode=puzzle&moves=7");
    expect(soloHref("puzzle")).toBe("/solo?mode=puzzle&moves=5");
  });

  it("round-trips through parseSoloRoute", () => {
    const href = soloHref("puzzle", 3);
    expect(parseSoloRoute(href.slice(href.indexOf("?")))).toEqual({
      mode: "puzzle",
      maxMoves: 3,
    });
  });
});
