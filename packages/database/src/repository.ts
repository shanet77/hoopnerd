import type {
  Player,
  PlayerConnection,
  GameRoomState,
  StatsResponse,
  SoloEndReason,
  SoloLeaderboardEntry,
  SoloMode,
  PersistedGameKind,
  PersistedGameRecord,
  PublicPlayer,
  PublicPlayerDetail,
  PublicRosterPlayer,
  PublicSeasonTeamRoster,
  PublicTeam,
  PublicTeammates,
} from "@repo/types";
import type { RosterSnapshot } from "./rosterGraph/RosterGraph";

export interface SoloRunRecord {
  userId: string;
  displayName: string;
  streakCount: number;
  endReason: SoloEndReason;
  startedAt: Date;
  mode: SoloMode;
}

export interface SoloRunRecordResult {
  bestStreak: number;
  isNewBest: boolean;
}

export interface DailyPuzzleRecord {
  puzzleDate: string;
  startPlayerId: number;
  targetPlayerId: number;
  par: number;
  maxMoves: number;
}

export interface DailyResultRecord {
  userId: string;
  puzzleDate: string;
  solved: boolean;
  movesUsed: number;
}

export interface TeamStint {
  player: PublicPlayer;
  teamId: number;
  seasonYear: number;
}

export interface PlayersRepository {
  searchPlayers(query: string): Promise<Player[]>;
  getRandomPlayer(): Promise<Player | null>;
  getRandomTopScorer(
    limit?: number,
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<Player | null>;
  getPlayerById(id: number): Promise<Player | null>;
  validateMove(
    playerAId: number,
    playerBId: number,
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<boolean>;
  getConnectionDetails(
    playerAId: number,
    playerBId: number,
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<PlayerConnection | null>;
  getTeammateIds(
    playerId: number,
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<number[]>;
  getValidCandidates(
    playerId: number,
    usedPlayerIds: number[],
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<Player[]>;
  hasAnyValidMove(
    playerId: number,
    usedPlayerIds: number[],
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<boolean>;
  getSeasons(): Promise<number[]>;
  searchPublicPlayers(query: string, limit: number): Promise<PublicPlayer[]>;
  getPublicPlayerDetail(id: number): Promise<PublicPlayerDetail | null>;
  getPlayerIdBySlug(slug: string): Promise<number | null>;
  listTeams(): Promise<PublicTeam[]>;
  getTeamByAbbreviation(abbreviation: string): Promise<PublicTeam | null>;
  getTeamRoster(
    teamId: number,
    seasonYear: number,
  ): Promise<PublicRosterPlayer[]>;
  getSeasonRosters(seasonYear: number): Promise<PublicSeasonTeamRoster[]>;
  getTeamStints(
    teamIds: number[],
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<TeamStint[]>;
  getPublicTeammates(
    playerId: number,
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<PublicTeammates | null>;
}

/** Bulk read of the roster graph, for building in-memory indexes. */
export interface RosterSnapshotSource {
  loadRosterSnapshot(): Promise<RosterSnapshot>;
}

export interface GameStateRepository {
  saveGameState(
    kind: PersistedGameKind,
    id: string,
    state: unknown,
  ): Promise<void>;
  loadGameStates<T = unknown>(
    kind: PersistedGameKind,
  ): Promise<PersistedGameRecord<T>[]>;
  deleteGameState(kind: PersistedGameKind, id: string): Promise<void>;
}

export interface StatsRepository {
  getStats(windowDays: number, timezone: string): Promise<StatsResponse>;
  recordGameStats(room: GameRoomState): Promise<void>;
}

export interface SoloRepository {
  recordSoloRun(run: SoloRunRecord): Promise<SoloRunRecordResult>;
  getSoloLeaderboard(
    windowDays: number,
    timezone: string,
    limit: number,
  ): Promise<SoloLeaderboardEntry[]>;
  getSoloBest(userId: string): Promise<number>;
  getDailyPuzzle(puzzleDate: string): Promise<DailyPuzzleRecord | null>;
  saveDailyPuzzle(record: DailyPuzzleRecord): Promise<DailyPuzzleRecord>;
  getDailyResult(
    userId: string,
    puzzleDate: string,
  ): Promise<DailyResultRecord | null>;
  saveDailyResult(record: DailyResultRecord): Promise<void>;
}

export interface DatasetSnapshot {
  version: string;
  updatedAt: Date | null;
  firstSeasonYear: number | null;
  lastSeasonYear: number | null;
  counts: {
    players: number;
    teams: number;
    seasons: number;
    rosterEntries: number;
  };
}

export interface DatasetRepository {
  getDatasetSnapshot(): Promise<DatasetSnapshot>;
}

export interface Repositories {
  players: PlayersRepository;
  dataset: DatasetRepository;
  stats: StatsRepository;
  gameStates: GameStateRepository;
  solo: SoloRepository;
}
