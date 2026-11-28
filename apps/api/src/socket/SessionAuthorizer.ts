import type { GameRoomState, Player } from "@repo/types";
import type { MatchEngine } from "../services/match/MatchEngine";
import { verifySessionToken } from "../socketAuth";
import type { SessionTokenClaims } from "../socketAuth";

export enum AuthErrorCode {
  INVALID_TOKEN = "AUTH_001",
  SESSION_EXPIRED = "AUTH_002",
  ROOM_MISMATCH = "AUTH_003",
  SOCKET_IDENTITY_MISMATCH = "AUTH_004",
  PLAYER_NOT_FOUND = "AUTH_005",
  ROOM_NOT_FOUND = "AUTH_006",
}

export class AuthError extends Error {
  constructor(
    public readonly code: AuthErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "AuthError";
  }
}

export interface ActorContext {
  readonly claims: SessionTokenClaims;
  readonly roomId: string;
  readonly playerId: number;
  readonly player: Player;
  readonly room: GameRoomState;
}

export class SessionAuthorizer {
  constructor(private readonly matchEngine: MatchEngine) {}

  verifyToken(token: string | undefined): SessionTokenClaims {
    if (!token) {
      throw new AuthError(AuthErrorCode.INVALID_TOKEN, "Session token required");
    }

    const claims = verifySessionToken(token);
    if (!claims) {
      throw new AuthError(AuthErrorCode.INVALID_TOKEN, "Invalid session token");
    }

    return claims;
  }

  authorize(
    socketId: string,
    token: string | undefined,
    eventRoomId: string,
  ): ActorContext {
    const claims = this.verifyToken(token);

    if (claims.roomId !== eventRoomId) {
      throw new AuthError(
        AuthErrorCode.ROOM_MISMATCH,
        "Session does not belong to this room",
      );
    }

    const binding = this.matchEngine.getSocketBinding(socketId);
    if (
      !binding ||
      binding.roomId !== claims.roomId ||
      binding.playerId !== claims.playerId
    ) {
      throw new AuthError(
        AuthErrorCode.SOCKET_IDENTITY_MISMATCH,
        "Socket identity does not match session",
      );
    }

    const room = this.matchEngine.getRoom(claims.roomId);
    if (!room) {
      throw new AuthError(AuthErrorCode.ROOM_NOT_FOUND, "Room not found");
    }

    const player = room.players.find((p) => p.id === claims.playerId);
    if (!player) {
      throw new AuthError(
        AuthErrorCode.PLAYER_NOT_FOUND,
        "Player is not part of this room",
      );
    }

    return { claims, roomId: claims.roomId, playerId: claims.playerId, player, room };
  }
}
