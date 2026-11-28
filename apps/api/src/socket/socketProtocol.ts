import type { Socket } from "socket.io";
import { normalizePlayerName, MAX_PLAYER_NAME_LENGTH } from "../socketAuth";
import { AuthError } from "./SessionAuthorizer";

export class ValidationError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ValidationError";
  }
}

export function requirePlayerName(raw: unknown): string {
  const normalized = normalizePlayerName(typeof raw === "string" ? raw : "");

  if (!normalized || normalized.length > MAX_PLAYER_NAME_LENGTH) {
    throw new ValidationError(
      "INVALID_NAME",
      `Name is required and must be ${MAX_PLAYER_NAME_LENGTH} characters or fewer.`,
    );
  }

  return normalized;
}

export function respondWithError(socket: Socket, error: unknown): void {
  if (error instanceof AuthError) {
    socket.emit("auth_error", { code: error.code, message: error.message });
    return;
  }

  if (error instanceof ValidationError) {
    socket.emit("validation_error", {
      code: error.code,
      message: error.message,
    });
    return;
  }

  console.error("Unhandled socket error:", error);
  socket.emit("game_error", "An internal server error occurred.");
}
