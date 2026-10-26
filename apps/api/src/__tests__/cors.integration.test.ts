import { afterAll, beforeAll, describe, expect, it } from "vitest";
import supertest from "supertest";
import type { Express } from "express";
import { createInMemoryRepositories } from "@repo/database";
import { createServer } from "../server";

const buildApp = (): Express =>
  createServer({ repositories: createInMemoryRepositories() }).app;

describe("public API CORS", () => {
  let app: Express;

  beforeAll(() => {
    app = buildApp();
  });

  it("allows any origin on public GET responses", async () => {
    const res = await supertest(app)
      .get("/api/v1/seasons")
      .set("Origin", "https://consumer.example")
      .expect(200);

    expect(res.headers["access-control-allow-origin"]).toBe("*");
  });

  it("answers public preflight without credentials", async () => {
    const res = await supertest(app)
      .options("/api/v1/players/search")
      .set("Origin", "https://consumer.example")
      .set("Access-Control-Request-Method", "GET");

    expect(res.status).toBe(204);
    expect(res.headers["access-control-allow-origin"]).toBe("*");
    expect(res.headers["access-control-allow-methods"]).toContain("GET");
    expect(res.headers["access-control-allow-credentials"]).toBeUndefined();
  });
});

describe("legacy CORS in production", () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalCorsOrigin = process.env.CORS_ORIGIN;
  let app: Express;

  beforeAll(() => {
    process.env.NODE_ENV = "production";
    process.env.CORS_ORIGIN = "https://hoopnerd.xyz";
    app = buildApp();
  });

  afterAll(() => {
    process.env.NODE_ENV = originalNodeEnv;
    if (originalCorsOrigin === undefined) {
      delete process.env.CORS_ORIGIN;
    } else {
      process.env.CORS_ORIGIN = originalCorsOrigin;
    }
  });

  it("still allows arbitrary origins on the public API", async () => {
    const res = await supertest(app)
      .get("/api/v1/seasons")
      .set("Origin", "https://consumer.example")
      .expect(200);

    expect(res.headers["access-control-allow-origin"]).toBe("*");
  });

  it("rejects a disallowed origin on a legacy route", async () => {
    const res = await supertest(app)
      .get("/api/version")
      .set("Origin", "https://evil.example")
      .expect(403);

    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    expect(res.body).toEqual({
      error: { code: "FORBIDDEN", message: "Origin not allowed." },
    });
  });

  it("allows the configured origin on a legacy route", async () => {
    const res = await supertest(app)
      .get("/api/version")
      .set("Origin", "https://hoopnerd.xyz")
      .expect(200);

    expect(res.headers["access-control-allow-origin"]).toBe(
      "https://hoopnerd.xyz",
    );
  });
});
