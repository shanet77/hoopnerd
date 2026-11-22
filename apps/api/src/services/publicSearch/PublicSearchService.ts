import type { FranchiseLineage, RosterSnapshotSource } from "@repo/database";
import type { PlayerSearchResult, PublicPlayer } from "@repo/types";
import type { PublicSeasonRange } from "../publicGraph/PublicGraphService";
import {
  PlayerSearchIndex,
  type PlayerSearchCriteria,
} from "./PlayerSearchIndex";

export interface PlayerSearchRequest {
  query?: string;
  team?: string;
  seasons?: PublicSeasonRange;
  active?: boolean;
  limit: number;
}

export interface GamePlayerSearchRequest {
  query: string;
  seasons?: PublicSeasonRange;
  limit: number;
}

export interface GamePlayerSearchQueries {
  searchWithCareerSpan(
    request: GamePlayerSearchRequest,
  ): Promise<PlayerSearchResult[]>;
}

export interface PublicSearchQueries {
  searchPlayers(request: PlayerSearchRequest): Promise<PublicPlayer[] | null>;
  listPlayers(): Promise<PublicPlayer[]>;
}

type PublicSearchServiceDependencies = {
  source: RosterSnapshotSource;
  resolveFranchise: (abbreviation: string) => FranchiseLineage;
};

export class PublicSearchService
  implements PublicSearchQueries, GamePlayerSearchQueries
{
  private indexPromise: Promise<PlayerSearchIndex> | null = null;

  constructor(private readonly deps: PublicSearchServiceDependencies) {}

  async warm(): Promise<void> {
    await this.index();
  }

  async searchPlayers(
    request: PlayerSearchRequest,
  ): Promise<PublicPlayer[] | null> {
    const index = await this.index();
    const criteria: PlayerSearchCriteria = {
      query: request.query,
      seasons: request.seasons,
      active: request.active,
    };
    if (request.team !== undefined) {
      const teamIds = index.teamIdsFor(
        this.deps.resolveFranchise(request.team),
      );
      if (teamIds.size === 0) return null;
      criteria.teamIds = teamIds;
    }
    return index.search(criteria, request.limit);
  }

  async searchWithCareerSpan(
    request: GamePlayerSearchRequest,
  ): Promise<PlayerSearchResult[]> {
    const index = await this.index();
    return index.searchWithCareerSpan(
      { query: request.query, seasons: request.seasons },
      request.limit,
    );
  }

  async listPlayers(): Promise<PublicPlayer[]> {
    const index = await this.index();
    return index.all();
  }

  private index(): Promise<PlayerSearchIndex> {
    if (!this.indexPromise) {
      this.indexPromise = this.deps.source
        .loadRosterSnapshot()
        .then((snapshot) => new PlayerSearchIndex(snapshot))
        .catch((error) => {
          this.indexPromise = null;
          throw error;
        });
    }
    return this.indexPromise;
  }
}
