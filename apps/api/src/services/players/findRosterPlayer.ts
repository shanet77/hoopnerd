import type { PlayersRepository } from "@repo/database";
import type { Player } from "@repo/types";

export async function findRosterPlayer(
  players: Pick<PlayersRepository, "getPlayerById">,
  submitted: Pick<Player, "id"> | undefined,
): Promise<Player | null> {
  const id = submitted?.id;
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) {
    return null;
  }
  const player = await players.getPlayerById(id);
  return player
    ? { id: player.id, name: player.name, position: player.position }
    : null;
}
