import supertest from "supertest";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createServer } from "../server";
import { Server as HttpServer } from "http";
import { io, Socket } from "socket.io-client";
import type { Player } from "@repo/types";
import { AddressInfo } from "net";
import type { Express } from "express";
import { createInMemoryRepositories } from "@repo/database";
import type { InMemoryRepositories } from "@repo/database";

const USER_ID = "11111111-2222-3333-4444-555555555555";

const seededPlayers: Player[] = Array.from({ length: 8 }, (_, i) => ({
  id: i + 1,
  name: `Player ${i + 1}`,
  position: "SG",
}));

const playerById = (id: number) => seededPlayers.find((p) => p.id === id)!;

const emitAndWait = <T>(
  client: Socket,
  event: string,
  payload: unknown,
  responseEvent: string,
): Promise<T> =>
  new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error(`${event} timed out`)),
      5000,
    );
    client.once(responseEvent, (response: T) => {
      clearTimeout(timeout);
      resolve(response);
    });
    client.emit(event, payload);
  });

describe("Solo repro long chain", () => {
  let app: Express;
  let server: HttpServer;
  let port: number;
  let client: Socket;
  let repositories: InMemoryRepositories;

  beforeAll(async () => {
    repositories = createInMemoryRepositories();
    repositories.players.seedPlayers(seededPlayers);
    for (let i = 1; i < 8; i++) {
      repositories.players.seedRoster(i, i + 1, 2005, 1, "Team");
      repositories.players.seedRoster(i + 1, i, 2005, 1, "Team");
    }
    const serverInstance = createServer({ repositories });
    app = serverInstance.app;
    server = serverInstance.server;
    await new Promise<void>((resolve) => {
      server.listen(0, () => {
        port = (server.address() as AddressInfo).port;
        resolve();
      });
    });
    client = io(`http://localhost:${port}`, {
      transports: ["websocket"],
      forceNew: true,
    });
    await new Promise<void>((resolve) => client.on("connect", resolve));
  });

  afterAll(async () => {
    client.disconnect();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("records the full chain length", async () => {
    const created = await emitAndWait<any>(
      client,
      "create_solo_run",
      { userId: USER_ID, displayName: "Shane" },
      "solo_run_created",
    );
    expect(created.success).toBe(true);
    const runState = created.runState;
    const used = new Set<number>([runState.startingPlayer.id]);
    let currentId = runState.startingPlayer.id;
    let moves = 0;
    let last: any = null;
    const adjacency = new Map<number, number[]>();
    for (let i = 1; i < 8; i++) {
      adjacency.set(i, [...(adjacency.get(i) ?? []), i + 1]);
      adjacency.set(i + 1, [...(adjacency.get(i + 1) ?? []), i]);
    }
    const firstUnused = (id: number) =>
      (adjacency.get(id) ?? []).find((n) => !used.has(n));

    let next = firstUnused(currentId);
    while (next !== undefined) {
      const nextId = next;
      const response = await emitAndWait<any>(
        client,
        "submit_solo_move",
        {
          runId: runState.roomId,
          runToken: created.runToken,
          connectedPlayer: playerById(nextId),
        },
        "solo_move_result",
      );
      moves += 1;
      used.add(nextId);
      currentId = nextId;
      last = response;
      console.log("move", moves, "resp streak", response.streak, "ended", response.ended, "success", response.success, response.message);
      if (response.ended) break;
      next = firstUnused(currentId);
    }

    console.log("FINAL", JSON.stringify(last, null, 2), "moves", moves);

    const leaderboard = await supertest(app)
      .get("/api/solo/leaderboard")
      .expect(200);
    console.log("LEADERBOARD", JSON.stringify(leaderboard.body));
    expect(leaderboard.body[0]?.streak).toBe(moves);
  });
});
