import type {
  Player,
  PlayerConnection,
  PublicPlayerDetail,
  PublicRosterPlayer,
  PublicSeasonTeamRoster,
  PublicSharedStint,
  PublicTeam,
  PublicTeammate,
  PublicTeammates,
} from "@repo/types";
import { formatSeasonLabel } from "@repo/types";
import type {
  PlayersRepository,
  RosterSnapshotSource,
  TeamStint,
} from "../repository";
import type { RosterSnapshot } from "./RosterGraph";
import {
  comparePublicSharedStints,
  comparePublicTeammates,
} from "../publicOrdering";
import { RosterGraph, toSeasonRange } from "./RosterGraph";

/**
 * PlayersRepository decorator that answers teammate/connection queries — the
 * gameplay hot path (move validation, CPU moves, puzzle solving) — from an
 * in-memory RosterGraph, and delegates everything else to `inner`.
 *
 * Roster data only changes when the seed runs, which happens before the API
 * is (re)started on deploy, so the graph is loaded once per process. It loads
 * lazily on first use; call `warm()` at boot to keep that off a request path.
 */
export class RosterGraphPlayersRepository implements PlayersRepository {
  private snapshotPromise: Promise<RosterSnapshot> | null = null;
  private graphPromise: Promise<RosterGraph> | null = null;

  constructor(
    private readonly inner: PlayersRepository,
    private readonly source: RosterSnapshotSource,
  ) {}

  async warm(): Promise<void> {
    await this.graph();
  }

  loadRosterSnapshot(): Promise<RosterSnapshot> {
    if (!this.snapshotPromise) {
      this.snapshotPromise = this.source.loadRosterSnapshot().catch((error) => {
        this.snapshotPromise = null;
        throw error;
      });
    }
    return this.snapshotPromise;
  }

  private graph(): Promise<RosterGraph> {
    if (!this.graphPromise) {
      this.graphPromise = this.loadRosterSnapshot()
        .then((snapshot) => new RosterGraph(snapshot))
        .catch((error) => {
          this.graphPromise = null;
          throw error;
        });
    }
    return this.graphPromise;
  }

  // --- graph-backed --------------------------------------------------------

  async getPlayerById(id: number): Promise<Player | null> {
    return (await this.graph()).getPlayer(id) ?? null;
  }

  async validateMove(
    playerAId: number,
    playerBId: number,
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<boolean> {
    const graph = await this.graph();
    return (
      graph.findSharedStint(
        playerAId,
        playerBId,
        toSeasonRange(seasonYearMin, seasonYearMax),
      ) !== null
    );
  }

  async getConnectionDetails(
    playerAId: number,
    playerBId: number,
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<PlayerConnection | null> {
    const graph = await this.graph();
    const from = graph.getPlayer(playerAId);
    const to = graph.getPlayer(playerBId);
    const stint = graph.findSharedStint(
      playerAId,
      playerBId,
      toSeasonRange(seasonYearMin, seasonYearMax),
    );
    if (!from || !to || !stint) return null;
    return {
      fromPlayer: from,
      toPlayer: to,
      seasonYear: stint.seasonYear,
      teamName: stint.teamName,
    };
  }

  async getTeammateIds(
    playerId: number,
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<number[]> {
    const graph = await this.graph();
    return [
      ...graph.teammateIds(playerId, toSeasonRange(seasonYearMin, seasonYearMax)),
    ];
  }

  async getValidCandidates(
    playerId: number,
    usedPlayerIds: number[],
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<Player[]> {
    const graph = await this.graph();
    const used = new Set(usedPlayerIds);
    const candidates: Player[] = [];
    for (const id of graph.teammateIds(
      playerId,
      toSeasonRange(seasonYearMin, seasonYearMax),
    )) {
      if (used.has(id)) continue;
      const player = graph.getPlayer(id);
      if (player) candidates.push(player);
    }
    return candidates.sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id);
  }

  async hasAnyValidMove(
    playerId: number,
    usedPlayerIds: number[],
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<boolean> {
    const graph = await this.graph();
    const used = new Set(usedPlayerIds);
    for (const id of graph.teammateIds(
      playerId,
      toSeasonRange(seasonYearMin, seasonYearMax),
    )) {
      if (!used.has(id)) return true;
    }
    return false;
  }

  // --- delegated -----------------------------------------------------------

  searchPlayers(query: string): Promise<Player[]> {
    return this.inner.searchPlayers(query);
  }

  getRandomPlayer(): Promise<Player | null> {
    return this.inner.getRandomPlayer();
  }

  getRandomTopScorer(
    limit?: number,
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<Player | null> {
    return this.inner.getRandomTopScorer(limit, seasonYearMin, seasonYearMax);
  }

  getSeasons(): Promise<number[]> {
    return this.inner.getSeasons();
  }

  getPublicPlayerDetail(id: number): Promise<PublicPlayerDetail | null> {
    return this.inner.getPublicPlayerDetail(id);
  }

  getPlayerIdBySlug(slug: string): Promise<number | null> {
    return this.inner.getPlayerIdBySlug(slug);
  }

  listTeams(): Promise<PublicTeam[]> {
    return this.inner.listTeams();
  }

  getTeamByAbbreviation(abbreviation: string): Promise<PublicTeam | null> {
    return this.inner.getTeamByAbbreviation(abbreviation);
  }

  getTeamRoster(
    teamId: number,
    seasonYear: number,
  ): Promise<PublicRosterPlayer[]> {
    return this.inner.getTeamRoster(teamId, seasonYear);
  }

  getSeasonRosters(seasonYear: number): Promise<PublicSeasonTeamRoster[]> {
    return this.inner.getSeasonRosters(seasonYear);
  }

  getTeamStints(
    teamIds: number[],
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<TeamStint[]> {
    return this.inner.getTeamStints(teamIds, seasonYearMin, seasonYearMax);
  }

  async getPublicTeammates(
    playerId: number,
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<PublicTeammates | null> {
    const graph = await this.graph();
    const player = graph.getPublicPlayer(playerId);
    if (!player) return null;

    const range = toSeasonRange(seasonYearMin, seasonYearMax);
    const teammates: PublicTeammate[] = [];
    for (const [teammateId, stints] of graph.teammateStints(playerId, range)) {
      const teammate = graph.getPublicPlayer(teammateId);
      if (!teammate) continue;
      teammates.push({
        player: teammate,
        shared: stints
          .map((stint) => {
            const team = graph.getPublicTeam(stint.teamId);
            return team
              ? {
                  seasonYear: stint.seasonYear,
                  seasonLabel: formatSeasonLabel(stint.seasonYear),
                  team,
                }
              : null;
          })
          .filter((stint): stint is PublicSharedStint => stint !== null)
          .sort(comparePublicSharedStints),
      });
    }
    teammates.sort(comparePublicTeammates);
    return { player, teammates };
  }
}
