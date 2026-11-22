import React, { useState } from "react";
import { ArrowDown, ChevronDown, ChevronUp } from "lucide-react";
import { Player, PlayerConnection } from "@repo/types";
import { teamAccent } from "../../app/lib/teamColors";

interface ChainBoardProps {
  startingPlayer: Player;
  connections: PlayerConnection[];
  visibleTail?: number;
}

interface ChainRow {
  player: Player;
  teamName?: string;
  seasonYear?: number;
}

const MIN_HIDDEN_TO_COLLAPSE = 2;

const buildRows = (
  startingPlayer: Player,
  connections: PlayerConnection[],
): ChainRow[] => {
  const rows: ChainRow[] = [{ player: startingPlayer }];
  for (const connection of connections) {
    if (rows.some((row) => row.player.id === connection.toPlayer.id)) continue;
    rows.push({
      player: connection.toPlayer,
      teamName: connection.teamName,
      seasonYear: connection.seasonYear,
    });
  }
  return rows;
};

const countHiddenRows = (rowCount: number, visibleTail?: number): number => {
  if (visibleTail === undefined) return 0;
  const hidden = rowCount - 1 - Math.max(1, visibleTail);
  return hidden >= MIN_HIDDEN_TO_COLLAPSE ? hidden : 0;
};

/**
 * The chain as a flat column of tiles, Poeltl-style: the starting player is
 * a green tile, every connection is a solid tile captioned with the shared
 * team and season, and the tile the next move must connect from is orange.
 * The connector arrow and a swatch beside the team caption take the team's
 * accent color so the chain can be scanned by color, while the caption text
 * stays neutral to keep its contrast.
 */
export function ChainBoard({
  startingPlayer,
  connections,
  visibleTail,
}: ChainBoardProps) {
  const rows = buildRows(startingPlayer, connections);
  const lastRow = rows[rows.length - 1];
  const [expandedAtLength, setExpandedAtLength] = useState<number | null>(null);
  const hiddenCount = countHiddenRows(rows.length, visibleTail);
  const expanded = expandedAtLength === rows.length;
  const collapsed = hiddenCount > 0 && !expanded;
  const isHidden = (index: number) => collapsed && index >= 1 && index <= hiddenCount;

  const toggle = hiddenCount > 0 ? (
    <li className="flex flex-col items-center w-full @4xl/board:hidden">
      <button
        type="button"
        onClick={() => setExpandedAtLength(expanded ? null : rows.length)}
        aria-expanded={expanded}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold uppercase tracking-widest text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
      >
        {expanded ? (
          <>
            <ChevronUp className="h-4 w-4" aria-hidden="true" />
            Hide earlier links
          </>
        ) : (
          <>
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
            {hiddenCount} earlier links
          </>
        )}
      </button>
      {collapsed ? (
        <ArrowDown className="h-4 w-4 my-1 text-gray-300 dark:text-gray-600" aria-hidden="true" />
      ) : null}
    </li>
  ) : null;

  return (
    <ol className="flex flex-col items-center" aria-label="Player connection chain">
      {rows.map((row, index) => {
        const isStart = index === 0;
        const isTarget = row === lastRow && connections.length > 0;
        const accent = teamAccent(row.teamName);
        const nextAccent = teamAccent(rows[index + 1]?.teamName);
        return (
          <React.Fragment key={`${row.player.id}-${index}`}>
            <li
              className={`flex-col items-center w-full ${isHidden(index) ? "hidden @4xl/board:flex" : "flex"}`}
            >
              {index > 0 && (
                <p className="flex items-center gap-1.5 py-1 text-[11px] font-bold uppercase tracking-widest text-gray-600 dark:text-gray-400">
                  {accent && (
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: accent }}
                      aria-hidden="true"
                    />
                  )}
                  {row.teamName ?? "Shared team"}
                  {row.seasonYear ? ` · ${row.seasonYear}` : ""}
                </p>
              )}
              <div
                className={`w-full max-w-xs px-4 py-3 rounded-md text-center transition-colors ${
                  isStart
                    ? "bg-success text-white"
                    : isTarget
                      ? "bg-basketball text-white"
                      : "bg-brand-600 dark:bg-brand-800 text-white"
                }`}
              >
                {(isStart || isTarget) && (
                  <span className="block text-[10px] font-bold uppercase tracking-widest opacity-80">
                    {isStart ? "Start" : "Connect from"}
                  </span>
                )}
                <span className="block font-title text-lg font-bold leading-tight">
                  {row.player.name}
                </span>
                {row.player.position && (
                  <span className="block text-[11px] font-bold uppercase tracking-widest opacity-80">
                    {row.player.position}
                  </span>
                )}
              </div>
              {index < rows.length - 1 && (
                <ArrowDown
                  className="h-4 w-4 my-1 text-gray-300 dark:text-gray-600"
                  style={nextAccent && !(isStart && collapsed) ? { color: nextAccent } : undefined}
                  aria-hidden="true"
                />
              )}
            </li>
            {isStart ? toggle : null}
          </React.Fragment>
        );
      })}
    </ol>
  );
}
