import { afterEach, describe, expect, it } from "vitest";
import supertest from "supertest";
import { createServer } from "http";
import type { Server as SocketIOServer } from "socket.io";
import { createSocketIOServer } from "..";

describe("createSocketIOServer", () => {
  let io: SocketIOServer | undefined;

  afterEach(async () => {
    await io?.close();
  });

  it("rejects the long-polling transport", async () => {
    const httpServer = createServer();
    io = createSocketIOServer(httpServer, ["*"]);

    const response = await supertest(httpServer).get(
      "/socket.io/?EIO=4&transport=polling",
    );

    expect(response.status).toBe(400);
  });
});
