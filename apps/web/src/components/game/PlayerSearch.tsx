"use client";

import React, { useRef, useEffect, useCallback, useId, useState } from "react";
import { LoaderCircle, Search } from "lucide-react";
import type { Player } from "@repo/types";
import { Input } from "@repo/ui/input";
import {
  usePlayerSearch,
  type PlayerSearchFilter,
} from "../../app/lib/usePlayerSearch";

interface PlayerSearchProps {
  apiHost: string;
  onPick: (player: Player) => Promise<boolean>;
  searchFilter: PlayerSearchFilter;
}

export function describeResultCount(
  query: string,
  resultCount: number,
): string {
  if (query.trim().length < 2) return "";
  if (resultCount === 0) return "No players found";
  return resultCount === 1 ? "1 player found" : `${resultCount} players found`;
}

export function PlayerSearch({
  apiHost,
  onPick,
  searchFilter,
}: PlayerSearchProps) {
  const {
    searchQuery,
    searchResults,
    handleSearchChange,
    clearSearch,
  } = usePlayerSearch(apiHost, searchFilter);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [pendingPlayer, setPendingPlayer] = useState<Player | null>(null);
  const listboxId = useId();
  const optionId = (index: number) => `${listboxId}-option-${index}`;
  const isExpanded = searchResults.length > 0;

  const pick = useCallback(
    async (player: Player) => {
      if (pendingPlayer) return;
      setPendingPlayer(player);
      const accepted = await onPick(player);
      setPendingPlayer(null);
      if (accepted) {
        clearSearch();
        setHighlightedIndex(-1);
      }
    },
    [pendingPlayer, onPick, clearSearch],
  );

  useEffect(() => {
    searchInputRef.current?.focus({ preventScroll: true });
  }, []);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (searchResults.length === 0) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        setHighlightedIndex((prev) =>
          prev < searchResults.length - 1 ? prev + 1 : 0,
        );
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setHighlightedIndex((prev) =>
          prev > 0 ? prev - 1 : searchResults.length - 1,
        );
      } else if (e.key === "Enter") {
        e.preventDefault();
        const player = searchResults[Math.max(0, highlightedIndex)];
        if (player) void pick(player);
      } else if (e.key === "Escape") {
        clearSearch();
        setHighlightedIndex(-1);
        searchInputRef.current?.blur();
      }
    },
    [searchResults, highlightedIndex, pick, clearSearch],
  );

  useEffect(() => {
    setHighlightedIndex(-1);
  }, [searchResults]);

  useEffect(() => {
    if (highlightedIndex < 0) return;
    document
      .getElementById(optionId(highlightedIndex))
      ?.scrollIntoView?.({ block: "nearest" });
  }, [highlightedIndex]);

  return (
    <div>
      <div>
        <Input
          type="text"
          label="Search Players"
          value={searchQuery}
          onChange={(e) => handleSearchChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Type a player name..."
          icon={<Search className="h-5 w-5" />}
          ref={searchInputRef}
          aria-busy={pendingPlayer !== null}
          role="combobox"
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={isExpanded}
          aria-controls={listboxId}
          aria-activedescendant={
            highlightedIndex >= 0 ? optionId(highlightedIndex) : undefined
          }
        />

        <ul
          id={listboxId}
          role="listbox"
          aria-label="Player search results"
          hidden={!isExpanded}
          className="mt-2 bg-white dark:bg-gray-800 border-2 border-gray-200 dark:border-gray-700 rounded-xl divide-y divide-gray-100 dark:divide-gray-700 max-h-60 overflow-y-auto"
        >
          {searchResults.map((player, index) => {
            const careerSpan = formatCareerSpan(
              player.firstSeasonYear,
              player.lastSeasonYear,
            );
            const isHighlighted = index === highlightedIndex;
            return (
              <li
                key={player.id}
                id={optionId(index)}
                role="option"
                aria-selected={isHighlighted}
                className={`p-3 cursor-pointer transition-colors flex items-center gap-3 w-full text-left ${
                  isHighlighted
                    ? "bg-brand-50 dark:bg-brand-900/30"
                    : "hover:bg-brand-50 dark:hover:bg-brand-900/30"
                }`}
                onMouseDown={(e) => e.preventDefault()}
                aria-disabled={pendingPlayer !== null}
                onClick={() => void pick(player)}
                onMouseEnter={() => setHighlightedIndex(index)}
              >
                <div
                  className="w-10 h-10 shrink-0 bg-brand-100 dark:bg-brand-900/40 rounded-full flex items-center justify-center font-bold text-brand-700 dark:text-brand-300"
                  aria-hidden="true"
                >
                  {player.name.charAt(0).toUpperCase()}
                </div>
                <div className="flex-1">
                  <span className="font-bold text-gray-800 dark:text-gray-100 block">
                    {player.name}
                  </span>
                  <span className="text-sm text-gray-500 dark:text-gray-400">
                    {[player.position, careerSpan].filter(Boolean).join(" · ")}
                  </span>
                </div>
                {pendingPlayer?.id === player.id ? (
                  <LoaderCircle
                    className="h-5 w-5 shrink-0 animate-spin text-brand-600 dark:text-brand-300"
                    aria-hidden="true"
                  />
                ) : null}
              </li>
            );
          })}
        </ul>

        {searchQuery.length >= 2 && searchResults.length === 0 && (
          <p
            className="mt-2 text-sm text-gray-600 dark:text-gray-400 text-center py-2"
            aria-hidden="true"
          >
            No players found
          </p>
        )}

        {!isExpanded && searchQuery.length < 2 ? (
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
            Pick a player to play your move. Enter plays the top match.
          </p>
        ) : null}

        <p className="sr-only" role="status" aria-live="polite">
          {pendingPlayer
            ? `Playing ${pendingPlayer.name}…`
            : describeResultCount(searchQuery, searchResults.length)}
        </p>
      </div>
    </div>
  );
}

export function formatCareerSpan(
  first: number | null,
  last: number | null,
): string {
  if (first === null || last === null) return "";
  return first === last ? String(first) : `${first}–${last}`;
}
