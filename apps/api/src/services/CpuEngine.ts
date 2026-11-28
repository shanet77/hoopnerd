import type { Player } from "@repo/types";
import type { PlayersRepository } from "@repo/database";

export interface CpuEngineDependencies {
  players: PlayersRepository;
}

export class CpuEngine {
  constructor(private deps: CpuEngineDependencies) {}

  async getBestMove(
    lastConnectedPlayer: Player,
    usedPlayerIds: number[],
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<Player | null> {
    const candidates = await this.getValidCandidates(
      lastConnectedPlayer.id,
      usedPlayerIds,
      seasonYearMin,
      seasonYearMax,
    );

    if (candidates.length === 0) {
      return null;
    }

    return this.pickRandom(candidates);
  }

  async getValidCandidates(
    playerId: number,
    usedPlayerIds: number[],
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): Promise<Player[]> {
    const { players } = this.deps;
    return players.getValidCandidates(
      playerId,
      usedPlayerIds,
      seasonYearMin,
      seasonYearMax,
    );
  }

  private pickRandom(candidates: Player[]): Player {
    const index = Math.floor(Math.random() * candidates.length);
    return candidates[index];
  }
}
