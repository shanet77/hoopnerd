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
  slug: string;
}

/** A player summary as exposed by the public API. */
export interface PublicPlayer {
  id: number;
  slug: string;
  name: string;
  position: string;
}

/** A player on a single team-season roster, with that season's attributes. */
export interface PublicRosterPlayer extends PublicPlayer {
  /** The player's age during that season, or `null` when unknown. */
  age: number | null;
  /** The player's NBA experience in seasons, or `null` when unknown. */
  experience: number | null;
  /** The player's listed position that season, or `null` when unknown. */
  seasonPosition: string | null;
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
  /** The player's age during that season, or `null` when unknown. */
  age: number | null;
  /** The player's NBA experience in seasons, or `null` when unknown. */
  experience: number | null;
  /** The player's listed position that season, or `null` when unknown. */
  position: string | null;
}

/**
 * Full player details including complete team-season history.
 *
 * A player traded mid-season appears once per team for that season, so
 * `rosters` can contain multiple entries with the same `seasonYear`.
 */
export interface PublicPlayerDetail {
  id: number;
  slug: string;
  name: string;
  position: string;
  rosters: PublicRosterEntry[];
}

/** A team's roster for a single season. */
export interface PublicTeamRoster {
  seasonYear: number;
  seasonLabel: string;
  team: PublicTeam;
  players: PublicRosterPlayer[];
}

export interface PublicSeasonTeamRoster {
  team: PublicTeam;
  players: PublicRosterPlayer[];
}

export interface PublicSeasonRosters {
  seasonYear: number;
  seasonLabel: string;
  teams: PublicSeasonTeamRoster[];
}

/** A season present in the dataset. */
export interface PublicSeason {
  /** The season's ending calendar year. `2024` means the 2023-24 season. */
  seasonYear: number;
  /** Display label for the season, e.g. "2023-24". */
  seasonLabel: string;
}

/** One team-season two players shared. */
export interface PublicSharedStint {
  /** The season's ending calendar year. `2024` means the 2023-24 season. */
  seasonYear: number;
  /** Display label for the season, e.g. "2023-24". */
  seasonLabel: string;
  /** The team both players were rostered on that season. */
  team: PublicTeam;
}

/** A teammate of a player, with the team-seasons they shared. */
export interface PublicTeammate {
  player: PublicPlayer;
  /** Shared team-seasons, newest first. */
  shared: PublicSharedStint[];
}

/** Response of the player teammates endpoint. */
export interface PublicTeammates {
  player: PublicPlayer;
  /** Ordered by shared-stint count desc, then name, then id. */
  teammates: PublicTeammate[];
}

export interface PublicPathStep {
  player: PublicPlayer;
  sharedWithPrevious: PublicSharedStint[];
}

export interface PublicConnectionPath {
  from: PublicPlayer;
  to: PublicPlayer;
  degrees: number | null;
  path: PublicPathStep[] | null;
  truncated: boolean;
}

export interface PublicCommonTeammate {
  player: PublicPlayer;
  sharedWithPlayer: PublicSharedStint[];
  sharedWithOther: PublicSharedStint[];
}

export interface PublicCommonTeammates {
  player: PublicPlayer;
  other: PublicPlayer;
  teammates: PublicCommonTeammate[];
}

export interface PublicTeamSeason {
  seasonYear: number;
  seasonLabel: string;
  team: PublicTeam;
}

export interface PublicFranchisePlayer {
  player: PublicPlayer;
  seasonCount: number;
  firstSeason: PublicSeason;
  lastSeason: PublicSeason;
  seasons: PublicTeamSeason[];
}

export interface PublicFranchisePlayers {
  team: PublicTeam;
  franchiseTeams: PublicTeam[];
  players: PublicFranchisePlayer[];
}

export interface PublicRosterArrival {
  player: PublicRosterPlayer;
  from: PublicTeam[];
}

export interface PublicRosterDeparture {
  player: PublicRosterPlayer;
  to: PublicTeam[];
}

export interface PublicRosterChanges {
  team: PublicTeam;
  seasonYear: number;
  seasonLabel: string;
  previousSeasonYear: number;
  previousSeasonLabel: string;
  arrivals: PublicRosterArrival[];
  departures: PublicRosterDeparture[];
  retained: PublicRosterPlayer[];
}

export interface PublicDatasetCounts {
  players: number;
  teams: number;
  seasons: number;
  rosterEntries: number;
}

export interface PublicDatasetCoverage {
  firstSeason: PublicSeason;
  lastSeason: PublicSeason;
}

export interface PublicDatasetMeta {
  datasetVersion: string;
  updatedAt: string | null;
  coverage: PublicDatasetCoverage | null;
  counts: PublicDatasetCounts;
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
