import { useCallback, useSyncExternalStore } from "react";

export type MediaQueryMatcher = (query: string) => MediaQueryList;

export interface ChainTailBreakpoint {
  query: string;
  tail: number;
}

export const CHAIN_TAIL_BREAKPOINTS: ChainTailBreakpoint[] = [
  { query: "(max-height: 500px)", tail: 1 },
  { query: "(max-height: 900px)", tail: 2 },
];

export const DEFAULT_CHAIN_TAIL = 3;

const browserMatcher: MediaQueryMatcher = (query) => window.matchMedia(query);

const hasMatchMedia = (): boolean =>
  typeof window !== "undefined" && typeof window.matchMedia === "function";

export const resolveChainTail = (
  matcher: MediaQueryMatcher | undefined,
  breakpoints: ChainTailBreakpoint[] = CHAIN_TAIL_BREAKPOINTS,
): number => {
  if (!matcher) return DEFAULT_CHAIN_TAIL;
  const match = breakpoints.find(({ query }) => matcher(query).matches);
  return match?.tail ?? DEFAULT_CHAIN_TAIL;
};

export function useVisibleChainTail(
  matcher: MediaQueryMatcher | undefined = hasMatchMedia() ? browserMatcher : undefined,
  breakpoints: ChainTailBreakpoint[] = CHAIN_TAIL_BREAKPOINTS,
): number {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!matcher) return () => {};
      const lists = breakpoints.map(({ query }) => matcher(query));
      lists.forEach((list) => list.addEventListener("change", onChange));
      return () =>
        lists.forEach((list) => list.removeEventListener("change", onChange));
    },
    [matcher, breakpoints],
  );

  return useSyncExternalStore(
    subscribe,
    () => resolveChainTail(matcher, breakpoints),
    () => DEFAULT_CHAIN_TAIL,
  );
}
