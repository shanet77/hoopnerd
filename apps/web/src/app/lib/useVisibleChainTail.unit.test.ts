import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import {
  DEFAULT_CHAIN_TAIL,
  resolveChainTail,
  useVisibleChainTail,
  type MediaQueryMatcher,
} from "./useVisibleChainTail";

const fakeMatcher = (initialHeight: number) => {
  let height = initialHeight;
  const listeners = new Set<() => void>();
  const matcher: MediaQueryMatcher = (query) => {
    const max = Number(query.match(/max-height: (\d+)px/)?.[1]);
    return {
      get matches() {
        return height <= max;
      },
      addEventListener: (_: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    } as unknown as MediaQueryList;
  };
  const resize = (next: number) => {
    height = next;
    listeners.forEach((listener) => listener());
  };
  return { matcher, resize, listeners };
};

describe("resolveChainTail", () => {
  it("falls back to the default without a media matcher", () => {
    expect(resolveChainTail(undefined)).toBe(DEFAULT_CHAIN_TAIL);
  });

  it.each([
    [375, 1],
    [667, 2],
    [900, 2],
    [1024, DEFAULT_CHAIN_TAIL],
  ])("shows %ipx-tall viewports a tail of %i", (height, tail) => {
    expect(resolveChainTail(fakeMatcher(height).matcher)).toBe(tail);
  });
});

describe("useVisibleChainTail", () => {
  it("updates when the viewport height crosses a breakpoint", () => {
    const fake = fakeMatcher(1024);
    const { result } = renderHook(() => useVisibleChainTail(fake.matcher));
    expect(result.current).toBe(DEFAULT_CHAIN_TAIL);

    act(() => fake.resize(400));
    expect(result.current).toBe(1);
  });

  it("unsubscribes on unmount", () => {
    const fake = fakeMatcher(667);
    const { unmount } = renderHook(() => useVisibleChainTail(fake.matcher));
    expect(fake.listeners.size).toBeGreaterThan(0);

    unmount();
    expect(fake.listeners.size).toBe(0);
  });

  it("uses the default when no matcher is available", () => {
    const { result } = renderHook(() => useVisibleChainTail(undefined));
    expect(result.current).toBe(DEFAULT_CHAIN_TAIL);
  });
});
