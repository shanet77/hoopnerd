import { formatSeasonLabel } from "@repo/types";
import type {
  Player,
  PlayerConnection,
  PublicPlayerDetail,
  PublicRosterEntry,
  PublicRosterPlayer,
  PublicSeasonTeamRoster,
  PublicSharedStint,
  PublicTeam,
  PublicTeammate,
  PublicTeammates,
} from "@repo/types";
import type { PlayersRepository, TeamStint } from "../repository";
import type { RosterSnapshot } from "../rosterGraph/RosterGraph";
import { planPlayerSlugs } from "../playerSlugs";
import {
  comparePublicSharedStints,
  comparePublicTeammates,
} from "../publicOrdering";

export interface InMemoryPlayerSeason {
  age: number | null;
  experience: number | null;
  position: string | null;
}

const UNKNOWN_PLAYER_SEASON: InMemoryPlayerSeason = {
  age: null,
  experience: null,
  position: null,
};

export class InMemoryPlayersRepository implements PlayersRepository {
  private players: Map<number, Player> = new Map();
  private teams: Map<number, PublicTeam> = new Map();
  private rosters: Array<{
    playerId: number;
    teammateId: number;
    seasonYear: number;
    teamId: number;
    teamName: string;
  }> = [];
  private playerSeasons: Map<string, InMemoryPlayerSeason> = new Map();
  private slugs: Map<number, string> | null = null;

  seedPlayers(players: Player[]) {
    for (const p of players) this.players.set(p.id, p);
    this.slugs = null;
  }

  seedRoster(
    playerId: number,
    teammateId: number,
    seasonYear: number,
    teamId: number,
    teamName: string,
  ) {
    this.rosters.push({
      playerId,
      teammateId,
      seasonYear,
      teamId,
      teamName,
    });
  }

  seedTeams(teams: Omit<PublicTeam, "slug">[]) {
    for (const team of teams) {
      this.teams.set(team.id, {
        ...team,
        slug: team.abbreviation.toLowerCase(),
      });
    }
  }

  private slugOf(playerId: number): string {
    this.slugs ??= planPlayerSlugs(
      Array.from(this.players.values()).map((p) => ({
        id: p.id,
        brefId: null,
        name: p.name,
      })),
    );
    return this.slugs.get(playerId) ?? "";
  }

  seedPlayerSeason(
    playerId: number,
    seasonYear: number,
    season: InMemoryPlayerSeason,
  ) {
    this.playerSeasons.set(`${playerId}:${seasonYear}`, season);
  }

  private playerSeason(
    playerId: number,
    seasonYear: number,
  ): InMemoryPlayerSeason {
    return (
      this.playerSeasons.get(`${playerId}:${seasonYear}`) ??
      UNKNOWN_PLAYER_SEASON
    );
  }

  async loadRosterSnapshot(): Promise<RosterSnapshot> {
    const stints = new Map<string, RosterSnapshot["stints"][number]>();
    for (const r of this.rosters) {
      for (const playerId of [r.playerId, r.teammateId]) {
        stints.set(`${playerId}:${r.teamId}:${r.seasonYear}`, {
          playerId,
          teamId: r.teamId,
          seasonYear: r.seasonYear,
        });
      }
    }
    return {
      players: Array.from(this.players.values()).map((p) => ({
        id: p.id,
        slug: this.slugOf(p.id),
        name: p.name,
        position: p.position,
      })),
      teams: Array.from(this.teams.values()),
      stints: Array.from(stints.values()),
    };
  }

  async searchPlayers(query: string): Promise<Player[]> {
    const q = query.trim().toLowerCase();
    return Array.from(this.players.values())
      .filter((p) => p.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((p) => ({
        ...p,
        seasons: Array.from(
          new Set(
            this.rosters
              .filter((r) => r.playerId === p.id)
              .map((r) => r.seasonYear),
          ),
        ),
      }));
  }

  async getRandomPlayer(): Promise<Player | null> {
    const all = Array.from(this.players.values());
    return all.length > 0 ? all[Math.floor(Math.random() * all.length)] : null;
  }

  async getRandomTopScorer(
    _limit?: number,
    _seasonYearMin?: number,
    _seasonYearMax?: number,
  ): Promise<Player | null> {
    if (_seasonYearMin === undefined || _seasonYearMax === undefined) {
      return this.getRandomPlayer();
    }
    const rostered = Array.from(this.players.values()).filter((p) =>
      this.rosters.some(
        (r) =>
          r.playerId === p.id &&
          r.seasonYear >= _seasonYearMin! &&
          r.seasonYear <= _seasonYearMax!,
      ),
    );
    return rostered.length > 0
      ? rostered[Math.floor(Math.random() * rostered.length)]
      : null;
  }

  async getPlayerById(id: number): Promise<Player | null> {
    return this.players.get(id) ?? null;
  }

  async validateMove(
    playerAId: number,
    playerBId: number,
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<boolean> {
    return this.rosters.some(
      (r) =>
        r.playerId === playerAId &&
        r.teammateId === playerBId &&
        (seasonYearMin === undefined ||
          seasonYearMax === undefined ||
          (r.seasonYear >= seasonYearMin && r.seasonYear <= seasonYearMax)),
    );
  }

  async getConnectionDetails(
    playerAId: number,
    playerBId: number,
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<PlayerConnection | null> {
    const match = this.rosters.find(
      (r) =>
        r.playerId === playerAId &&
        r.teammateId === playerBId &&
        (seasonYearMin === undefined ||
          seasonYearMax === undefined ||
          (r.seasonYear >= seasonYearMin && r.seasonYear <= seasonYearMax)),
    );
    if (!match) return null;
    const from = this.players.get(match.playerId);
    const to = this.players.get(match.teammateId);
    if (!from || !to) return null;
    return {
      fromPlayer: { id: from.id, name: from.name, position: from.position },
      toPlayer: { id: to.id, name: to.name, position: to.position },
      seasonYear: match.seasonYear,
      teamName: match.teamName,
    };
  }

  async getValidCandidates(
    playerId: number,
    usedPlayerIds: number[],
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<Player[]> {
    const used = new Set(usedPlayerIds);
    const teammateIds = new Set<number>();
    for (const r of this.rosters) {
      if (
        r.playerId === playerId &&
        !used.has(r.teammateId) &&
        (seasonYearMin === undefined ||
          seasonYearMax === undefined ||
          (r.seasonYear >= seasonYearMin && r.seasonYear <= seasonYearMax))
      ) {
        teammateIds.add(r.teammateId);
      }
    }
    return Array.from(teammateIds)
      .map((id) => this.players.get(id))
      .filter((p): p is Player => p !== undefined)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async getTeammateIds(
    playerId: number,
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<number[]> {
    const ids = new Set<number>();
    for (const r of this.rosters) {
      if (
        r.playerId === playerId &&
        (seasonYearMin === undefined ||
          seasonYearMax === undefined ||
          (r.seasonYear >= seasonYearMin && r.seasonYear <= seasonYearMax))
      ) {
        ids.add(r.teammateId);
      }
    }
    return Array.from(ids);
  }

  async hasAnyValidMove(
    playerId: number,
    usedPlayerIds: number[],
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<boolean> {
    const candidates = await this.getValidCandidates(
      playerId,
      usedPlayerIds,
      seasonYearMin,
      seasonYearMax,
    );
    return candidates.length > 0;
  }

  async getSeasons(): Promise<number[]> {
    const years = new Set(this.rosters.map((r) => r.seasonYear));
    return Array.from(years).sort((a, b) => b - a);
  }

  async getPublicPlayerDetail(
    id: number,
  ): Promise<PublicPlayerDetail | null> {
    const player = this.players.get(id);
    if (!player) return null;

    const seen = new Set<string>();
    const rosters: PublicRosterEntry[] = [];
    for (const r of this.rosters) {
      if (r.playerId !== id) continue;
      const key = `${r.seasonYear}:${r.teamId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rosters.push({
        seasonYear: r.seasonYear,
        seasonLabel: formatSeasonLabel(r.seasonYear),
        team: this.teams.get(r.teamId) ?? {
          id: r.teamId,
          abbreviation: "",
          name: r.teamName,
          city: "",
          slug: "",
        },
        ...this.playerSeason(id, r.seasonYear),
      });
    }
    rosters.sort(
      (a, b) =>
        b.seasonYear - a.seasonYear ||
        a.team.name.localeCompare(b.team.name) ||
        a.team.id - b.team.id,
    );

    return {
      id: player.id,
      slug: this.slugOf(player.id),
      name: player.name,
      position: player.position,
      rosters,
    };
  }

  async getPlayerIdBySlug(slug: string): Promise<number | null> {
    for (const id of this.players.keys()) {
      if (this.slugOf(id) === slug) return id;
    }
    return null;
  }

  async listTeams(): Promise<PublicTeam[]> {
    return Array.from(this.teams.values()).sort(
      (a, b) => a.name.localeCompare(b.name) || a.id - b.id,
    );
  }

  async getTeamByAbbreviation(
    abbreviation: string,
  ): Promise<PublicTeam | null> {
    const target = abbreviation.toUpperCase();
    return (
      Array.from(this.teams.values()).find(
        (team) => team.abbreviation.toUpperCase() === target,
      ) ?? null
    );
  }

  async getTeamRoster(
    teamId: number,
    seasonYear: number,
  ): Promise<PublicRosterPlayer[]> {
    const ids = new Set<number>();
    for (const r of this.rosters) {
      if (r.teamId !== teamId || r.seasonYear !== seasonYear) continue;
      ids.add(r.playerId);
      ids.add(r.teammateId);
    }
    return Array.from(ids)
      .map((id) => this.players.get(id))
      .filter((p): p is Player => p !== undefined)
      .sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id)
      .map((p) => {
        const season = this.playerSeason(p.id, seasonYear);
        return {
          id: p.id,
          slug: this.slugOf(p.id),
          name: p.name,
          position: p.position,
          age: season.age,
          experience: season.experience,
          seasonPosition: season.position,
        };
      });
  }

  async getSeasonRosters(
    seasonYear: number,
  ): Promise<PublicSeasonTeamRoster[]> {
    const teamIds = new Set(
      this.rosters
        .filter((r) => r.seasonYear === seasonYear)
        .map((r) => r.teamId),
    );
    const teams = (await this.listTeams()).filter((team) =>
      teamIds.has(team.id),
    );
    return Promise.all(
      teams.map(async (team) => ({
        team,
        players: await this.getTeamRoster(team.id, seasonYear),
      })),
    );
  }

  async getTeamStints(
    teamIds: number[],
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<TeamStint[]> {
    const teams = new Set(teamIds);
    const ranged = seasonYearMin !== undefined && seasonYearMax !== undefined;
    const seen = new Set<string>();
    const stints: TeamStint[] = [];
    for (const r of this.rosters) {
      if (!teams.has(r.teamId)) continue;
      if (
        ranged &&
        (r.seasonYear < seasonYearMin || r.seasonYear > seasonYearMax)
      ) {
        continue;
      }
      for (const playerId of [r.playerId, r.teammateId]) {
        const key = `${playerId}:${r.teamId}:${r.seasonYear}`;
        const player = this.players.get(playerId);
        if (seen.has(key) || !player) continue;
        seen.add(key);
        stints.push({
          player: {
            id: player.id,
            slug: this.slugOf(player.id),
            name: player.name,
            position: player.position,
          },
          teamId: r.teamId,
          seasonYear: r.seasonYear,
        });
      }
    }
    return stints;
  }

  async getPublicTeammates(
    playerId: number,
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<PublicTeammates | null> {
    const player = this.players.get(playerId);
    if (!player) return null;

    const byTeammate = new Map<number, PublicSharedStint[]>();
    for (const r of this.rosters) {
      if (r.playerId !== playerId) continue;
      if (
        seasonYearMin !== undefined &&
        seasonYearMax !== undefined &&
        (r.seasonYear < seasonYearMin || r.seasonYear > seasonYearMax)
      ) {
        continue;
      }
      const shared = byTeammate.get(r.teammateId) ?? [];
      shared.push({
        seasonYear: r.seasonYear,
        seasonLabel: formatSeasonLabel(r.seasonYear),
        team:
          this.teams.get(r.teamId) ?? {
            id: r.teamId,
            abbreviation: "",
            name: r.teamName,
            city: "",
            slug: "",
          },
      });
      byTeammate.set(r.teammateId, shared);
    }

    const teammates: PublicTeammate[] = [];
    for (const [teammateId, shared] of byTeammate) {
      const teammate = this.players.get(teammateId);
      if (!teammate) continue;
      shared.sort(comparePublicSharedStints);
      teammates.push({
        player: {
          id: teammate.id,
          slug: this.slugOf(teammate.id),
          name: teammate.name,
          position: teammate.position,
        },
        shared,
      });
    }
    teammates.sort(comparePublicTeammates);

    return {
      player: {
        id: player.id,
        slug: this.slugOf(player.id),
        name: player.name,
        position: player.position,
      },
      teammates,
    };
  }
}
