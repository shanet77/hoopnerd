"use client";

import React, { useRef, useEffect, useCallback, useId } from "react";
import { CircleUser, Search } from "lucide-react";
import type { Player } from "@repo/types";
import { Input } from "@repo/ui/input";
import {
  usePlayerSearch,
  type PlayerSearchFilter,
} from "../../app/lib/usePlayerSearch";

interface PlayerSearchProps {
  apiHost: string;
  selectedPlayer: Player | null;
  onSelect: (player: Player) => void;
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
  selectedPlayer,
  onSelect,
  searchFilter,
}: PlayerSearchProps) {
  const {
    searchQuery,
    searchResults,
    handleSearchChange,
    clearSearch,
  } = usePlayerSearch(apiHost, searchFilter);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const [highlightedIndex, setHighlightedIndex] = React.useState(-1);
  const listboxId = useId();
  const optionId = (index: number) => `${listboxId}-option-${index}`;
  const isExpanded = searchResults.length > 0;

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
      } else if (e.key === "Enter" && highlightedIndex >= 0) {
        e.preventDefault();
        const player = searchResults[highlightedIndex];
        if (player) {
          onSelect(player);
          clearSearch();
          setHighlightedIndex(-1);
        }
      } else if (e.key === "Escape") {
        clearSearch();
        setHighlightedIndex(-1);
        searchInputRef.current?.blur();
      }
    },
    [searchResults, highlightedIndex, onSelect, clearSearch],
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

  const handleSelect = (player: Player) => {
    onSelect(player);
    clearSearch();
    setHighlightedIndex(-1);
  };

  return (
    <div className="space-y-4">
      <div>
        <Input
          type="text"
          label="Selected Player"
          value={selectedPlayer?.name || ""}
          readOnly
          onClick={() => searchInputRef.current?.focus()}
          placeholder="Currently Selected Player"
          icon={<CircleUser className="h-5 w-5" />}
        />
      </div>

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
                onClick={() => handleSelect(player)}
                onMouseEnter={() => setHighlightedIndex(index)}
              >
                <div
                  className="w-10 h-10 shrink-0 bg-brand-100 dark:bg-brand-900/40 rounded-full flex items-center justify-center font-bold text-brand-700 dark:text-brand-300"
                  aria-hidden="true"
                >
                  {player.name.charAt(0).toUpperCase()}
                </div>
                <div>
                  <span className="font-bold text-gray-800 dark:text-gray-100 block">
                    {player.name}
                  </span>
                  <span className="text-sm text-gray-500 dark:text-gray-400">
                    {[player.position, careerSpan].filter(Boolean).join(" · ")}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>

        {searchQuery.length >= 2 && searchResults.length === 0 && (
          <p
            className="mt-2 text-sm text-gray-400 dark:text-gray-500 text-center py-2"
            aria-hidden="true"
          >
            No players found
          </p>
        )}

        <p className="sr-only" role="status" aria-live="polite">
          {describeResultCount(searchQuery, searchResults.length)}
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
