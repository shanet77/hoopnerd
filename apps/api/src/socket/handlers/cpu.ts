import { Socket } from "socket.io";
import { CreateCpuGameRequest } from "@repo/types";
import { MatchEngine } from "../../services/match/MatchEngine";
import { issueSessionToken } from "../../socketAuth";
import { requirePlayerName, respondWithError } from "../socketProtocol";
import { toClientRoom } from "../clientPayload";

export function registerCpuGameHandlers(
  socket: Socket,
  matchEngine: MatchEngine,
): void {
  socket.on("create_cpu_game", async (data: CreateCpuGameRequest) => {
    let normalizedName: string;
    try {
      normalizedName = requirePlayerName(data.playerName);
    } catch (error) {
      respondWithError(socket, error);
      socket.emit("cpu_game_created", {
        success: false,
        message: error instanceof Error ? error.message : "Invalid request.",
      });
      return;
    }

    const { seasonYearMin, seasonYearMax } = data;

    const roomId = Math.random().toString(36).substring(2, 8).toUpperCase();

    try {
      const { room, humanPlayer } = matchEngine.createCpuGame(
        roomId,
        normalizedName,
        "easy",
        socket.id,
        seasonYearMin,
        seasonYearMax,
      );

      socket.join(roomId);
      matchEngine.bindSocket(socket.id, roomId, humanPlayer.id);
      const playerToken = issueSessionToken(roomId, humanPlayer.id);

      const started = await matchEngine.start(roomId);
      if (!started) {
        socket.emit("cpu_game_created", {
          success: false,
          message: "Failed to start CPU game.",
        });
        return;
      }

      socket.emit("cpu_game_created", {
        success: true,
        message: "CPU game created!",
        roomId,
        roomState: toClientRoom(room),
        playerToken,
        playerId: humanPlayer.id,
      });
    } catch (err) {
      console.error("Error creating CPU game:", err);
      socket.emit("cpu_game_created", {
        success: false,
        message: "Internal error creating CPU game.",
      });
    }
  });
}
