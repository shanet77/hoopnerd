import type { SoloMode } from "@repo/types";

export const SOLO_MODES: readonly SoloMode[] = ["daily", "streak", "puzzle"];
export const PUZZLE_MOVE_OPTIONS = [3, 5, 7] as const;
export const DEFAULT_SOLO_MODE: SoloMode = "daily";
export const DEFAULT_PUZZLE_MOVES = 5;

export type SoloRoute = { mode: SoloMode; maxMoves: number };

const isSoloMode = (value: string | null): value is SoloMode =>
  value !== null && (SOLO_MODES as readonly string[]).includes(value);

const isMoveOption = (value: number) =>
  (PUZZLE_MOVE_OPTIONS as readonly number[]).includes(value);

export function parseSoloRoute(search: string): SoloRoute {
  const params = new URLSearchParams(search);
  const modeParam = params.get("mode");
  const mode = isSoloMode(modeParam) ? modeParam : DEFAULT_SOLO_MODE;
  const movesParam = Number.parseInt(params.get("moves") ?? "", 10);
  const maxMoves = isMoveOption(movesParam) ? movesParam : DEFAULT_PUZZLE_MOVES;
  return { mode, maxMoves };
}

export function soloHref(mode: SoloMode, maxMoves?: number): string {
  if (mode === "puzzle") {
    const moves =
      maxMoves !== undefined && isMoveOption(maxMoves)
        ? maxMoves
        : DEFAULT_PUZZLE_MOVES;
    return `/solo?mode=puzzle&moves=${moves}`;
  }
  return `/solo?mode=${mode}`;
}
