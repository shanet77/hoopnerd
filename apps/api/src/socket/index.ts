import { Server as SocketIOServer } from "socket.io";
import { Server as HttpServer } from "http";
import { Socket } from "socket.io";
import { MatchEngine } from "../services/match/MatchEngine";
import { SoloEngine } from "../services/solo/SoloEngine";
import { registerRoomHandlers } from "./handlers/room";
import { registerMatchmakingHandlers } from "./handlers/matchmaking";
import { registerGameHandlers } from "./handlers/game";
import { registerCpuGameHandlers } from "./handlers/cpu";
import { registerSoloGameHandlers } from "./handlers/solo";

export function createSocketIOServer(
  httpServer: HttpServer,
  allowedOrigins: string[],
): SocketIOServer {
  return new SocketIOServer(httpServer, {
    transports: ["websocket"],
    cors: {
      origin: allowedOrigins.includes("*") ? "*" : allowedOrigins,
      methods: ["GET", "POST", "OPTIONS"],
    },
  });
}

export function registerSocketHandlers(
  io: SocketIOServer,
  matchEngine: MatchEngine,
  socket: Socket,
  cpuEnabled = true,
  soloEngine?: SoloEngine,
): void {
  console.log(`User connected: ${socket.id}`);

  registerRoomHandlers(socket, matchEngine);
  registerMatchmakingHandlers(socket, matchEngine);
  registerGameHandlers(socket, matchEngine);
  if (cpuEnabled) {
    registerCpuGameHandlers(socket, matchEngine);
  }
  if (soloEngine) {
    registerSoloGameHandlers(socket, soloEngine);
  }

  socket.on("disconnect", () => {
    console.log(`User disconnected: ${socket.id}`);
    matchEngine.handleDisconnect(socket.id);
  });
}

export function setupSocketIO(
  io: SocketIOServer,
  matchEngine: MatchEngine,
  cpuEnabled = true,
  soloEngine?: SoloEngine,
): void {
  io.on("connection", (socket: Socket) => {
    registerSocketHandlers(io, matchEngine, socket, cpuEnabled, soloEngine);
  });
}
