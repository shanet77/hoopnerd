import type { GameRoomState, Player } from "@repo/types";
import type { MatchEvent } from "../services/match/MatchEngine";

export const toClientPlayer = ({
  socketId: _socketId,
  ...player
}: Player): Player => player;

const toClientPlayerOrNull = <T extends Player | null | undefined>(
  player: T,
): T => (player ? (toClientPlayer(player) as T) : player);

export const toClientRoom = (room: GameRoomState): GameRoomState => ({
  ...room,
  players: room.players.map(toClientPlayer),
  winner: toClientPlayerOrNull(room.winner),
});

export const toClientEventPayload = (event: MatchEvent): unknown => {
  switch (event.type) {
    case "game_started":
    case "room_updated":
      return toClientRoom(event.payload);
    case "turn_changed":
      return { ...event.payload, player: toClientPlayer(event.payload.player) };
    case "game_over":
      return {
        ...event.payload,
        winner: toClientPlayerOrNull(event.payload.winner),
      };
    case "move_submitted":
      return event.payload.roomState
        ? { ...event.payload, roomState: toClientRoom(event.payload.roomState) }
        : event.payload;
    default:
      return event.payload;
  }
};
