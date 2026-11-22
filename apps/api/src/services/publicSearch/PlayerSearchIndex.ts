import type { RosterSnapshot } from "@repo/database";
import type {
  PlayerSearchResult,
  PublicPlayer,
  PublicTeam,
} from "@repo/types";
import { nameCost, normalizeName, type NormalizedName } from "./nameMatching";

export interface PlayerSearchCriteria {
  query?: string;
  teamIds?: ReadonlySet<number>;
  seasons?: { min: number; max: number };
  active?: boolean;
}

interface Stint {
  teamId: number;
  seasonYear: number;
}

interface IndexedPlayer {
  player: PublicPlayer;
  name: NormalizedName;
  stints: Stint[];
  firstSeasonYear: number | null;
  lastSeasonYear: number | null;
}

interface Hit {
  entry: IndexedPlayer;
  cost: number;
}

export class PlayerSearchIndex {
  private readonly entries: IndexedPlayer[];
  private readonly teamsByAbbreviation = new Map<string, PublicTeam>();
  readonly latestSeasonYear: number | null;

  constructor(snapshot: RosterSnapshot) {
    for (const team of snapshot.teams) {
      this.teamsByAbbreviation.set(team.abbreviation.toUpperCase(), team);
    }

    const stintsByPlayer = new Map<number, Stint[]>();
    let latest: number | null = null;
    for (const { playerId, teamId, seasonYear } of snapshot.stints) {
      const stints = stintsByPlayer.get(playerId) ?? [];
      stints.push({ teamId, seasonYear });
      stintsByPlayer.set(playerId, stints);
      if (latest === null || seasonYear > latest) latest = seasonYear;
    }
    this.latestSeasonYear = latest;

    this.entries = snapshot.players.map((player) => {
      const stints = stintsByPlayer.get(player.id) ?? [];
      return {
        player,
        name: normalizeName(player.name),
        stints,
        firstSeasonYear: stints.reduce<number | null>(
          (min, stint) =>
            min === null || stint.seasonYear < min ? stint.seasonYear : min,
          null,
        ),
        lastSeasonYear: stints.reduce<number | null>(
          (max, stint) =>
            max === null || stint.seasonYear > max ? stint.seasonYear : max,
          null,
        ),
      };
    });
  }

  all(): PublicPlayer[] {
    return this.entries
      .map((entry) => entry.player)
      .sort((a, b) => a.id - b.id);
  }

  teamIdsFor(abbreviations: readonly string[]): Set<number> {
    const ids = new Set<number>();
    for (const abbreviation of abbreviations) {
      const team = this.teamsByAbbreviation.get(abbreviation.toUpperCase());
      if (team) ids.add(team.id);
    }
    return ids;
  }

  search(criteria: PlayerSearchCriteria, limit: number): PublicPlayer[] {
    return this.rank(criteria, limit).map((entry) => entry.player);
  }

  searchWithCareerSpan(
    criteria: PlayerSearchCriteria,
    limit: number,
  ): PlayerSearchResult[] {
    return this.rank(criteria, limit).map(
      ({ player, firstSeasonYear, lastSeasonYear }) => ({
        id: player.id,
        name: player.name,
        position: player.position,
        firstSeasonYear,
        lastSeasonYear,
      }),
    );
  }

  private rank(criteria: PlayerSearchCriteria, limit: number): IndexedPlayer[] {
    const query =
      criteria.query === undefined ? null : normalizeName(criteria.query);
    const hits: Hit[] = [];
    for (const entry of this.entries) {
      if (!this.passesFilters(entry, criteria)) continue;
      const cost = query === null ? 0 : nameCost(query, entry.name);
      if (cost !== null) hits.push({ entry, cost });
    }
    return hits
      .sort(compareHits)
      .slice(0, limit)
      .map((hit) => hit.entry);
  }

  private passesFilters(
    entry: IndexedPlayer,
    { teamIds, seasons, active }: PlayerSearchCriteria,
  ): boolean {
    if (active !== undefined) {
      const isActive =
        this.latestSeasonYear !== null &&
        entry.lastSeasonYear === this.latestSeasonYear;
      if (isActive !== active) return false;
    }
    if (teamIds === undefined && seasons === undefined) return true;
    return entry.stints.some(
      (stint) =>
        (teamIds === undefined || teamIds.has(stint.teamId)) &&
        (seasons === undefined ||
          (stint.seasonYear >= seasons.min && stint.seasonYear <= seasons.max)),
    );
  }
}

const compareHits = (a: Hit, b: Hit): number =>
  a.cost - b.cost ||
  (b.entry.lastSeasonYear ?? 0) - (a.entry.lastSeasonYear ?? 0) ||
  a.entry.player.name.localeCompare(b.entry.player.name) ||
  a.entry.player.id - b.entry.player.id;
