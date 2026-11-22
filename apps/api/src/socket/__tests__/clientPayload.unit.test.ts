import { describe, expect, it, vi } from "vitest";
import type { Server as SocketIOServer } from "socket.io";
import { buildTestPlayer, buildTestRoom } from "@repo/types";
import { toClientEventPayload, toClientRoom } from "../clientPayload";
import { SocketMatchEventSink } from "../MatchSocketAdapter";

const human = buildTestPlayer({ id: 1, name: "Ana", socketId: "sock-a" });
const rival = buildTestPlayer({ id: 2, name: "Ben", socketId: "sock-b" });
const room = buildTestRoom("ROOM1", { players: [human, rival], winner: rival });

describe("toClientRoom", () => {
  it("strips socket ids from players and the winner", () => {
    const clientRoom = toClientRoom(room);
    for (const player of clientRoom.players) {
      expect(player).not.toHaveProperty("socketId");
    }
    expect(clientRoom.winner).not.toHaveProperty("socketId");
    expect(clientRoom.players.map((p) => p.name)).toEqual(["Ana", "Ben"]);
  });

  it("leaves the server-side room untouched", () => {
    toClientRoom(room);
    expect(room.players[0].socketId).toBe("sock-a");
  });
});

describe("toClientEventPayload", () => {
  it("strips socket ids from every player-bearing event", () => {
    const payloads = [
      toClientEventPayload({ type: "room_updated", roomId: "ROOM1", payload: room }),
      toClientEventPayload({ type: "game_started", roomId: "ROOM1", payload: room }),
      toClientEventPayload({
        type: "turn_changed",
        roomId: "ROOM1",
        payload: { player: human, turnDeadline: 5000 },
      }),
      toClientEventPayload({
        type: "game_over",
        roomId: "ROOM1",
        payload: { winner: rival, reason: "timeout" },
      }),
      toClientEventPayload({
        type: "move_submitted",
        roomId: "ROOM1",
        payload: { success: true, message: "ok", roomState: room },
      }),
    ];
    expect(JSON.stringify(payloads)).not.toContain("socketId");
  });
});

describe("SocketMatchEventSink", () => {
  it("broadcasts the client payload to the room", () => {
    const emit = vi.fn();
    const to = vi.fn().mockReturnValue({ emit });
    const sink = new SocketMatchEventSink({ to } as unknown as SocketIOServer);

    sink.publish({
      type: "turn_changed",
      roomId: "ROOM1",
      payload: { player: human, turnDeadline: 5000 },
    });

    expect(to).toHaveBeenCalledWith("ROOM1");
    expect(emit).toHaveBeenCalledWith("turn_changed", {
      player: { id: 1, name: "Ana", position: "G", isCpu: false },
      turnDeadline: 5000,
    });
  });
});
