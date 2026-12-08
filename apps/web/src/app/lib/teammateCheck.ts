import type { PublicSharedStint, PublicTeammates } from "@repo/types";
import type { PublicApiClient } from "./publicApiClient";

export interface TeammateCheckResult {
  playedTogether: boolean;
  shared: PublicSharedStint[];
}

export type CheckTeammates = (
  playerId: number,
  otherId: number,
) => Promise<TeammateCheckResult>;

interface TeammateCheckerDependencies {
  api: Pick<PublicApiClient, "getTeammates">;
}

export class TeammateCheckError extends Error {
  constructor(readonly playerId: number) {
    super(`Player ${playerId} was not found`);
    this.name = "TeammateCheckError";
  }
}

export function sharedStintsWith(
  teammates: PublicTeammates,
  otherId: number,
): PublicSharedStint[] {
  return (
    teammates.teammates.find((teammate) => teammate.player.id === otherId)
      ?.shared ?? []
  );
}

export function createTeammateChecker({
  api,
}: TeammateCheckerDependencies): CheckTeammates {
  return async (playerId, otherId) => {
    const teammates = await api.getTeammates(String(playerId));
    if (!teammates) throw new TeammateCheckError(playerId);
    const shared = sharedStintsWith(teammates, otherId);
    return { playedTogether: shared.length > 0, shared };
  };
}
