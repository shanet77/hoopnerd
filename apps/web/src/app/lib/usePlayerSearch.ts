"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import type { PlayerSearchResult } from "@repo/types";

export interface PlayerSearchFilter {
  usedPlayerIds: number[];
  seasonYearMin?: number;
  seasonYearMax?: number;
}

export const VISIBLE_RESULT_LIMIT = 20;
export const MAX_RESULT_LIMIT = 50;

export function buildSearchUrl(
  apiHost: string,
  query: string,
  filter: PlayerSearchFilter,
): string {
  const params = new URLSearchParams({
    q: query,
    limit: String(
      Math.min(
        MAX_RESULT_LIMIT,
        VISIBLE_RESULT_LIMIT + filter.usedPlayerIds.length,
      ),
    ),
  });
  if (filter.seasonYearMin !== undefined && filter.seasonYearMax !== undefined) {
    params.set("seasonMin", String(filter.seasonYearMin));
    params.set("seasonMax", String(filter.seasonYearMax));
  }
  return `${apiHost}/api/players/search?${params}`;
}

export function excludeUsedPlayers(
  players: PlayerSearchResult[],
  usedPlayerIds: number[],
): PlayerSearchResult[] {
  const used = new Set(usedPlayerIds);
  return players
    .filter((player) => !used.has(player.id))
    .slice(0, VISIBLE_RESULT_LIMIT);
}

export function usePlayerSearch(
  apiHost: string,
  filter: PlayerSearchFilter,
) {
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<PlayerSearchResult[]>([]);
  const debounceRef = useRef<NodeJS.Timeout | null>(null);
  const requestRef = useRef<AbortController | null>(null);

  const cancelPending = useCallback(() => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    requestRef.current?.abort();
    requestRef.current = null;
  }, []);

  useEffect(() => cancelPending, [cancelPending]);

  const filterRef = useRef(filter);
  filterRef.current = filter;

  const searchPlayers = useCallback(
    async (query: string) => {
      if (query.trim().length < 2) {
        setSearchResults([]);
        return;
      }

      const controller = new AbortController();
      requestRef.current = controller;

      try {
        const filter = filterRef.current;
        const response = await fetch(buildSearchUrl(apiHost, query, filter), {
          signal: controller.signal,
        });
        const players: PlayerSearchResult[] = await response.json();
        if (controller.signal.aborted) return;
        setSearchResults(excludeUsedPlayers(players, filter.usedPlayerIds));
      } catch (error) {
        if (controller.signal.aborted) return;
        console.error("Error searching players:", error);
        setSearchResults([]);
      } finally {
        if (requestRef.current === controller) {
          requestRef.current = null;
        }
      }
    },
    [apiHost],
  );

  const handleSearchChange = useCallback(
    (query: string) => {
      setSearchQuery(query);
      cancelPending();

      if (query.length >= 2) {
        debounceRef.current = setTimeout(() => {
          searchPlayers(query);
        }, 150);
      } else {
        setSearchResults([]);
      }
    },
    [searchPlayers, cancelPending],
  );

  const clearSearch = useCallback(() => {
    setSearchQuery("");
    setSearchResults([]);
    cancelPending();
  }, [cancelPending]);

  return {
    searchQuery,
    searchResults,
    setSearchQuery,
    handleSearchChange,
    clearSearch,
  };
}
