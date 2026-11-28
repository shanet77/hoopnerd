import type { CpuDifficulty, GameRoomState, Player } from "@repo/types";
import { SocketBindingManager, SocketBinding } from "../SocketBindingManager";
import { recordGameStats } from "../StatsRecorder";
import { IdleSweeper } from "../persistence/IdleSweeper";
import { CpuOpponent } from "./CpuOpponent";
import type { MatchEngineDependencies, MatchEvent, MoveOutcome } from "./events";
import { MatchPersistence } from "./MatchPersistence";
import { KeyedSerialQueue } from "./KeyedSerialQueue";
import { MatchRules, type MoveRejection } from "./MatchRules";
import { RoomRegistry } from "./roomRegistry";
import { TurnController } from "./TurnController";

export type { SocketBinding } from "../SocketBindingManager";
export type {
  MatchEngineDependencies,
  MatchEvent,
  MatchEventSink,
  MoveOutcome,
} from "./events";

const DEFAULT_LOBBY_IDLE_TTL_MS = 2 * 60 * 60 * 1000;
const DEFAULT_SWEEP_INTERVAL_MS = 5 * 60 * 1000;

export class MatchEngine {
  private readonly registry: RoomRegistry;
  private readonly rules: MatchRules;
  private readonly persistence: MatchPersistence;
  private readonly turnController: TurnController;
  private readonly cpuOpponent: CpuOpponent;
  private readonly socketBindings: SocketBindingManager;
  private readonly turnTimeoutMs: number;
  private readonly lobbyIdleTtlMs: number;
  private readonly sweeper: IdleSweeper<GameRoomState>;
  private readonly moveQueue = new KeyedSerialQueue();
  private roomActivity = new Map<string, number>();

  constructor(private deps: MatchEngineDependencies) {
    this.turnTimeoutMs =
      deps.turnTimeoutMs ?? (Number(process.env.TURN_TIMEOUT_MS) || 25000);
    this.registry = new RoomRegistry(this.turnTimeoutMs);
    this.lobbyIdleTtlMs =
      deps.lobbyTtlMs ??
      (Number(process.env.ROOM_IDLE_TTL_MS) || DEFAULT_LOBBY_IDLE_TTL_MS);
    this.rules = new MatchRules(deps.players);
    this.persistence = new MatchPersistence(deps.gameStates);
    this.cpuOpponent = new CpuOpponent({
      cpuEngine: deps.cpuEngine,
      getRoom: (roomId) => this.registry.getRoom(roomId),
      getCpuGame: (roomId) => this.registry.getCpuGame(roomId),
      applyMove: (roomId, playerId, connectedPlayer) =>
        this.applyMove(roomId, playerId, connectedPlayer),
      forfeit: (roomId, winner, reason) => this.forfeit(roomId, winner, reason),
      publish: (event) => this.publish(event),
    });
    this.turnController = new TurnController({
      turnTimeoutMs: this.turnTimeoutMs,
      now: deps.now ?? Date.now,
      getRoom: (roomId) => this.registry.getRoom(roomId),
      publish: (event) => this.publish(event),
      forfeit: (roomId, winner, reason) => this.forfeit(roomId, winner, reason),
      runCpuTurn: (roomId, cpuPlayer, room) =>
        void this.cpuOpponent.runCpuTurn(roomId, cpuPlayer, room),
    });
    this.socketBindings = new SocketBindingManager(
      (socketId) => deps.sink.disconnectSocket(socketId),
      (roomId, playerId) => this.removePlayer(roomId, playerId, "disconnected"),
      deps.disconnectGraceMs,
    );
    const sweepIntervalMs = deps.sweepIntervalMs ?? DEFAULT_SWEEP_INTERVAL_MS;
    this.sweeper = new IdleSweeper({
      intervalMs: sweepIntervalMs,
      idleTtlMs: this.lobbyIdleTtlMs,
      entries: () => this.registry.rooms(),
      lastActivityAt: (roomId) => this.roomActivity.get(roomId) ?? 0,
      isEvictable: (room) => !room.gameStarted,
      onEvict: (roomId) => this.destroyRoom(roomId),
    });
  }

  async restore(): Promise<void> {
    await this.persistence.restore(
      {
        lobbyTtlMs: this.lobbyIdleTtlMs,
        hasCpuEngine: !!this.deps.cpuEngine,
        now: Date.now(),
      },
      (roomId, snapshot, updatedAt) => {
        const restoredRoom: GameRoomState = {
          ...snapshot.room,
          turnDurationMs: this.turnTimeoutMs,
          players: snapshot.room.players.map(
            ({ socketId: _socketId, ...player }) => player,
          ),
        };
        this.registry.setRoom(roomId, restoredRoom);
        this.roomActivity.set(roomId, updatedAt.getTime());

        if (snapshot.cpuDifficulty) {
          const cpuPlayer = restoredRoom.players.find(
            (player) => player.isCpu,
          );
          if (cpuPlayer) {
            this.registry.setCpuGame(roomId, {
              cpuPlayer,
              difficulty: snapshot.cpuDifficulty,
            });
          }
        }

        if (restoredRoom.gameStarted) {
          this.turnController.armTurn(restoredRoom);
          this.turnController.startTurnTimer(roomId);
        }
      },
    );
  }

  stop(): void {
    this.sweeper.stop();
    this.turnController.clearAll();
  }

  createRoom(roomId: string, friendsOnly = false): GameRoomState {
    const room = this.registry.createRoom(roomId, friendsOnly);
    void this.persistRoom(roomId);
    return room;
  }

  getRoom(roomId: string): GameRoomState | undefined {
    return this.registry.getRoom(roomId);
  }

  getOrCreateRoom(roomId: string): GameRoomState {
    const existing = this.registry.getRoom(roomId);
    if (existing) return existing;

    const room = this.registry.createRoom(roomId);
    void this.persistRoom(roomId);
    return room;
  }

  async saveRoom(roomId: string): Promise<void> {
    await this.persistRoom(roomId);
  }

  findAvailablePublicRoom(excludeName?: string): string | null {
    return this.registry.findAvailablePublicRoom(excludeName);
  }

  bindSocket(socketId: string, roomId: string, playerId: number): void {
    this.socketBindings.bindSocket(socketId, roomId, playerId);
  }

  getSocketBinding(socketId: string): SocketBinding | undefined {
    return this.socketBindings.getSocketBinding(socketId);
  }

  removeSocketBinding(socketId: string): void {
    this.socketBindings.removeSocketBinding(socketId);
  }

  clearDisconnectGraceTimer(roomId: string, playerId: number): void {
    this.socketBindings.clearDisconnectGraceTimer(roomId, playerId);
  }

  handleDisconnect(socketId: string): void {
    this.socketBindings.handleDisconnect(socketId);
  }

  /**
   * Creates a human-vs-CPU room and registers the bot's difficulty so the
   * engine can drive its turns internally. Not persisted until `start()`:
   * callers start CPU games immediately, so a pre-start snapshot would be
   * overwritten right away.
   */
  createCpuGame(
    roomId: string,
    humanPlayerName: string,
    difficulty: CpuDifficulty,
    humanSocketId: string,
    seasonYearMin?: number,
    seasonYearMax?: number,
  ): { room: GameRoomState; humanPlayer: Player; cpuPlayer: Player } {
    const created = this.registry.createCpuGame(
      roomId,
      humanPlayerName,
      difficulty,
      humanSocketId,
      seasonYearMin,
      seasonYearMax,
    );
    return created;
  }

  async start(roomId: string): Promise<boolean> {
    const room = this.registry.getRoom(roomId);
    if (!room || room.players.length < 2 || room.gameStarted) {
      return false;
    }

    room.gameStarted = true;
    room.currentPlayerIndex = Math.floor(Math.random() * room.players.length);

    let startingPlayer: Player | null = null;
    try {
      startingPlayer = await this.deps.players.getRandomTopScorer(
        undefined,
        room.seasonYearMin,
        room.seasonYearMax,
      );
    } catch (error) {
      console.error(
        `[MatchEngine] Room ${roomId} — starting-player query failed:`,
        error,
      );
    }

    if (!startingPlayer) {
      room.gameStarted = false;
      this.publish({
        type: "game_error",
        roomId,
        payload: "No players available to start the game.",
      });
      return false;
    }

    room.startingPlayer = startingPlayer;
    room.lastConnectedPlayer = startingPlayer;
    this.turnController.armTurn(room);
    await this.persistRoom(roomId);
    this.publish({ type: "game_started", roomId, payload: room });
    this.turnController.startTurnTimer(roomId);
    return true;
  }

  applyMove(
    roomId: string,
    playerId: number,
    submittedPlayer: Pick<Player, "id">,
  ): Promise<MoveOutcome> {
    return this.moveQueue.run(roomId, () =>
      this.applyMoveExclusively(roomId, playerId, submittedPlayer),
    );
  }

  private async applyMoveExclusively(
    roomId: string,
    playerId: number,
    submittedPlayer: Pick<Player, "id">,
  ): Promise<MoveOutcome> {
    const room = this.registry.getRoom(roomId);
    const connectedPlayer = await this.findRosterPlayer(submittedPlayer);
    const rejection = this.rules.checkPreconditions(
      room,
      playerId,
      connectedPlayer,
    );
    if (!room || !connectedPlayer || rejection) {
      return this.rejectWith(roomId, room, rejection);
    }

    const resolved = await this.rules.resolveConnection(room, connectedPlayer);
    if ("rejection" in resolved) {
      return this.rejectWith(roomId, room, resolved.rejection);
    }

    const currentRoom = this.registry.getRoom(roomId);
    const staleRejection =
      currentRoom === room
        ? this.rules.checkPreconditions(room, playerId, connectedPlayer)
        : { message: "Game is not active." };
    if (staleRejection) {
      return this.rejectWith(roomId, currentRoom, staleRejection);
    }

    if (resolved.connection) {
      room.connections.push(resolved.connection);
    }

    const previousConnectedPlayer = this.rules.recordMove(
      room,
      connectedPlayer,
    );
    await this.persistRoom(roomId);

    const outcome: MoveOutcome = {
      success: true,
      message: `${connectedPlayer.name} connected to ${previousConnectedPlayer ? "chain" : "start"}!`,
      roomState: room,
    };
    this.publish({ type: "move_submitted", roomId, payload: outcome });
    this.turnController.switchTurn(roomId);
    return outcome;
  }

  forfeit(roomId: string, winner: Player | null, reason: string): void {
    const room = this.registry.getRoom(roomId);
    if (!room || room.gameCompleted) return;

    room.gameCompleted = true;
    room.winner = winner;
    room.turnDeadline = null;

    this.turnController.clearTimer(roomId);
    this.registry.deleteCpuGame(roomId);
    this.publish({
      type: "game_over",
      roomId,
      payload: { winner, reason },
    });
    recordGameStats(this.deps.stats, room)
      .catch((error) => {
        console.error("Error recording stats:", error);
      })
      .finally(() => {
        if (this.registry.getRoom(roomId)?.gameCompleted !== false) {
          void this.persistence.delete(roomId);
        }
      });
  }

  async requestRematch(roomId: string, playerId: number): Promise<boolean> {
    const room = this.registry.getRoom(roomId);
    if (!room || !room.gameCompleted) return false;
    if (room.players.some((player) => player.isCpu)) return false;
    if (!room.players.some((player) => player.id === playerId)) return false;

    const ready = new Set([...(room.rematchReadyIds ?? []), playerId]);
    room.rematchReadyIds = room.players
      .filter((player) => ready.has(player.id))
      .map((player) => player.id);
    this.publish({ type: "room_updated", roomId, payload: room });
    return this.startRematchIfReady(roomId);
  }

  private async startRematchIfReady(roomId: string): Promise<boolean> {
    const room = this.registry.getRoom(roomId);
    if (!room || !room.gameCompleted || room.players.length < 2) return false;

    const ready = new Set(room.rematchReadyIds ?? []);
    if (!room.players.every((player) => ready.has(player.id))) return false;

    room.gameStarted = false;
    room.gameCompleted = false;
    room.winner = null;
    room.startingPlayer = null;
    room.lastConnectedPlayer = null;
    room.moves = [];
    room.connections = [];
    room.statsRecorded = false;
    room.rematchReadyIds = [];
    room.turnDeadline = null;
    return this.start(roomId);
  }

  removePlayer(
    roomId: string,
    playerId: number,
    reason: "left" | "disconnected",
  ): void {
    const room = this.registry.getRoom(roomId);
    if (!room) return;

    const playerIndex = room.players.findIndex(
      (player) => player.id === playerId,
    );
    if (playerIndex === -1) return;

    const removedPlayer = room.players[playerIndex];
    room.players.splice(playerIndex, 1);
    if (room.rematchReadyIds) {
      room.rematchReadyIds = room.rematchReadyIds.filter((id) => id !== playerId);
    }
    this.publish({
      type: "player_disconnected",
      roomId,
      payload: removedPlayer.name,
    });

    if (room.gameStarted && !room.gameCompleted && room.players.length < 2) {
      const winner = room.players[0] || null;
      this.forfeit(
        roomId,
        winner,
        reason === "left"
          ? "Opponent left the room."
          : "Opponent disconnected.",
      );
    }

    room.currentPlayerIndex =
      room.players.length > 0
        ? room.currentPlayerIndex % room.players.length
        : 0;
    this.publish({ type: "room_updated", roomId, payload: room });

    if (room.players.length === 0) {
      this.destroyRoom(roomId);
    } else if (!room.gameCompleted) {
      void this.persistRoom(roomId);
    } else {
      void this.startRematchIfReady(roomId);
    }
  }

  private persistRoom(roomId: string): Promise<void> {
    const room = this.registry.getRoom(roomId);
    if (!room) {
      return this.persistence.delete(roomId);
    }

    this.roomActivity.set(roomId, Date.now());
    const cpuGame = this.registry.getCpuGame(roomId);
    return this.persistence.save(roomId, room, cpuGame?.difficulty);
  }

  private async findRosterPlayer(
    submitted: Pick<Player, "id"> | undefined,
  ): Promise<Player | null> {
    const id = submitted?.id;
    if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) {
      return null;
    }
    const player = await this.deps.players.getPlayerById(id);
    return player
      ? { id: player.id, name: player.name, position: player.position }
      : null;
  }

  private rejectWith(
    roomId: string,
    room: GameRoomState | undefined,
    rejection: MoveRejection | null,
  ): MoveOutcome {
    if (!rejection) {
      return this.rejectMove(roomId, room, "Game is not active.");
    }
    return this.rejectMove(roomId, room, rejection.message, {
      errorPlayer: rejection.errorPlayer,
      expectedPlayer: rejection.expectedPlayer,
    });
  }

  private rejectMove(
    roomId: string,
    room: GameRoomState | undefined,
    message: string,
    extra?: { errorPlayer?: string; expectedPlayer?: string },
  ): MoveOutcome {
    const outcome: MoveOutcome = { success: false, message, ...extra };
    this.publish({ type: "move_submitted", roomId, payload: outcome });
    if (room) {
      this.publish({ type: "room_updated", roomId, payload: room });
    }
    return outcome;
  }

  private destroyRoom(roomId: string): void {
    this.turnController.clearTimer(roomId);
    this.registry.deleteRoom(roomId);
    this.roomActivity.delete(roomId);
    void this.persistence.delete(roomId);
  }

  private publish(event: MatchEvent): void {
    this.deps.sink.publish(event);
  }
}
