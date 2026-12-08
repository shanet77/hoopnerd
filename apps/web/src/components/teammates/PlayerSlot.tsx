"use client";

import { X } from "lucide-react";
import type { PlayerSearchResult } from "@repo/types";
import { PlayerSearch, formatCareerSpan } from "../game/PlayerSearch";

interface PlayerSlotProps {
  apiHost: string;
  label: string;
  player: PlayerSearchResult | null;
  autoFocus?: boolean;
  onChange: (player: PlayerSearchResult | null) => void;
}

const NO_FILTER = { usedPlayerIds: [] };

export function PlayerSlot({
  apiHost,
  label,
  player,
  autoFocus = false,
  onChange,
}: PlayerSlotProps) {
  if (!player) {
    return (
      <PlayerSearch
        apiHost={apiHost}
        label={label}
        autoFocus={autoFocus}
        searchFilter={NO_FILTER}
        onPick={async (picked) => {
          onChange(picked);
          return true;
        }}
      />
    );
  }

  const careerSpan = formatCareerSpan(
    player.firstSeasonYear,
    player.lastSeasonYear,
  );

  return (
    <div className="flex items-center gap-3 rounded-xl border-2 border-brand-200 dark:border-brand-800 bg-white dark:bg-gray-800 p-3">
      <div
        className="w-10 h-10 shrink-0 bg-brand-100 dark:bg-brand-900/40 rounded-full flex items-center justify-center font-bold text-brand-700 dark:text-brand-300"
        aria-hidden="true"
      >
        {player.name.charAt(0).toUpperCase()}
      </div>
      <div className="flex-1 min-w-0">
        <span className="block truncate font-bold text-gray-800 dark:text-gray-100">
          {player.name}
        </span>
        <span className="text-sm text-gray-500 dark:text-gray-400">
          {[player.position, careerSpan].filter(Boolean).join(" · ")}
        </span>
      </div>
      <button
        type="button"
        onClick={() => onChange(null)}
        aria-label={`Clear ${player.name}`}
        className="shrink-0 rounded-lg p-2 text-gray-500 hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-gray-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
      >
        <X className="h-5 w-5" aria-hidden="true" />
      </button>
    </div>
  );
}
