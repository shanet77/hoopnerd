/**
 * Public, read-only NBA API contract (v1).
 *
 * These types are the stable public surface. They intentionally differ from
 * the internal `Player` type, which carries game-specific fields such as
 * `socketId` and `isCpu` that must never be exposed.
 *
 * All IDs are HoopNerd database IDs, not official NBA identifiers.
 */

/** A team as exposed by the public API. */
export interface PublicTeam {
  id: number;
  /** Three-letter team abbreviation, e.g. "LAL". */
  abbreviation: string;
  /** Team name without the city, e.g. "Lakers". */
  name: string;
  /** Team city, e.g. "Los Angeles". */
  city: string;
}

/** A player summary as exposed by the public API. */
export interface PublicPlayer {
  id: number;
  name: string;
  position: string;
}

/** One player-team-season roster row. */
export interface PublicRosterEntry {
  /**
   * The season's ending calendar year. `2024` means the 2023-24 season.
   */
  seasonYear: number;
  /** Display label for the season, e.g. "2023-24". */
  seasonLabel: string;
  team: PublicTeam;
}

/**
 * Full player details including complete team-season history.
 *
 * A player traded mid-season appears once per team for that season, so
 * `rosters` can contain multiple entries with the same `seasonYear`.
 */
export interface PublicPlayerDetail {
  id: number;
  name: string;
  position: string;
  rosters: PublicRosterEntry[];
}

/** A team's roster for a single season. */
export interface PublicTeamRoster {
  seasonYear: number;
  seasonLabel: string;
  team: PublicTeam;
  players: PublicPlayer[];
}

/** A season present in the dataset. */
export interface PublicSeason {
  /** The season's ending calendar year. `2024` means the 2023-24 season. */
  seasonYear: number;
  /** Display label for the season, e.g. "2023-24". */
  seasonLabel: string;
}

/** Documented public API error codes. */
export type PublicApiErrorCode =
  | "PLAYER_NOT_FOUND"
  | "TEAM_NOT_FOUND"
  | "INVALID_REQUEST"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR";

/** The consistent error envelope for the public API. */
export interface ApiError {
  error: {
    code: PublicApiErrorCode;
    message: string;
  };
}

/** The success envelope for the public API. */
export interface ApiResponse<T> {
  data: T;
}
