import { describe, expect, it } from "vitest";
import express from "express";
import supertest from "supertest";
import { createInMemoryRepositories } from "@repo/database";
import { createServer } from "../server";
import {
  createRateLimiter,
  INTERNAL_TOKEN_HEADER,
  parseInternalToken,
  parseRateLimitMax,
  RATE_LIMIT_MAX,
} from "../middleware/rateLimit";

const buildLimitedApp = (limit: number, internalToken?: string) => {
  const app = express();
  app.use("/api", createRateLimiter({ windowMs: 60_000, limit, internalToken }));
  app.get("/api/seasons", (_req, res) => res.json({ data: [] }));
  app.get("/api/version", (_req, res) => res.json({ version: "test" }));
  return app;
};

const buildServerApp = () =>
  createServer({ repositories: createInMemoryRepositories() }).app;

describe("parseRateLimitMax", () => {
  it("defaults when unset or invalid", () => {
    expect(parseRateLimitMax(undefined)).toBe(RATE_LIMIT_MAX);
    expect(parseRateLimitMax("abc")).toBe(RATE_LIMIT_MAX);
    expect(parseRateLimitMax("0")).toBe(RATE_LIMIT_MAX);
    expect(parseRateLimitMax("-5")).toBe(RATE_LIMIT_MAX);
  });

  it("accepts a positive integer", () => {
    expect(parseRateLimitMax("120")).toBe(120);
  });
});

describe("parseInternalToken", () => {
  it("treats unset or blank values as no token", () => {
    expect(parseInternalToken(undefined)).toBeUndefined();
    expect(parseInternalToken("")).toBeUndefined();
    expect(parseInternalToken("   ")).toBeUndefined();
  });

  it("trims a configured token", () => {
    expect(parseInternalToken(" secret ")).toBe("secret");
  });
});

describe("rate limiter middleware", () => {
  it("allows up to the limit, then returns 429 with Retry-After", async () => {
    const app = buildLimitedApp(2);

    const allowed = await supertest(app).get("/api/seasons").expect(200);
    await supertest(app).get("/api/seasons").expect(200);
    expect(allowed.headers["ratelimit"]).toBeDefined();

    const blocked = await supertest(app).get("/api/seasons").expect(429);

    expect(blocked.body).toEqual({
      error: {
        code: "RATE_LIMITED",
        message: "Too many requests. Please try again later.",
      },
    });
    expect(blocked.headers["retry-after"]).toBeDefined();
    expect(blocked.headers["cache-control"]).toBeUndefined();
  });

  it("exempts the version probe from the budget", async () => {
    const app = buildLimitedApp(2);

    for (let i = 0; i < 5; i += 1) {
      await supertest(app).get("/api/version").expect(200);
    }

    await supertest(app).get("/api/seasons").expect(200);
    await supertest(app).get("/api/seasons").expect(200);
    await supertest(app).get("/api/seasons").expect(429);
  });

  it("exempts preflight requests from the budget", async () => {
    const app = buildLimitedApp(1);

    const preflight = await supertest(app).options("/api/seasons");
    expect(preflight.status).not.toBe(429);
    await supertest(app).options("/api/seasons");

    await supertest(app).get("/api/seasons").expect(200);
    await supertest(app).get("/api/seasons").expect(429);
  });

  it("exempts requests carrying the internal token", async () => {
    const app = buildLimitedApp(1, "secret");

    for (let i = 0; i < 5; i += 1) {
      await supertest(app)
        .get("/api/seasons")
        .set(INTERNAL_TOKEN_HEADER, "secret")
        .expect(200);
    }

    await supertest(app).get("/api/seasons").expect(200);
    await supertest(app).get("/api/seasons").expect(429);
  });

  it("limits requests carrying a wrong internal token", async () => {
    const app = buildLimitedApp(1, "secret");

    await supertest(app)
      .get("/api/seasons")
      .set(INTERNAL_TOKEN_HEADER, "guess")
      .expect(200);
    await supertest(app)
      .get("/api/seasons")
      .set(INTERNAL_TOKEN_HEADER, "guess")
      .expect(429);
  });

  it("ignores the header when no internal token is configured", async () => {
    const app = buildLimitedApp(1);

    await supertest(app)
      .get("/api/seasons")
      .set(INTERNAL_TOKEN_HEADER, "anything")
      .expect(200);
    await supertest(app)
      .get("/api/seasons")
      .set(INTERNAL_TOKEN_HEADER, "anything")
      .expect(429);
  });

  it("tracks separate budgets per client IP", async () => {
    const app = buildLimitedApp(1);
    app.set("trust proxy", 1);

    await supertest(app)
      .get("/api/seasons")
      .set("X-Forwarded-For", "203.0.113.1")
      .expect(200);
    await supertest(app)
      .get("/api/seasons")
      .set("X-Forwarded-For", "203.0.113.1")
      .expect(429);
    await supertest(app)
      .get("/api/seasons")
      .set("X-Forwarded-For", "203.0.113.2")
      .expect(200);
  });
});

describe("rate limiter wiring", () => {
  it("shares one budget across public and legacy routes", async () => {
    const app = buildServerApp();

    for (let i = 0; i < 60; i += 1) {
      await supertest(app).get("/api/v1/seasons").expect(200);
    }

    await supertest(app).get("/api/v1/seasons").expect(429);
    await supertest(app).get("/api/players/search?q=test").expect(429);
  });

  it("never limits the version probe", async () => {
    const app = buildServerApp();

    for (let i = 0; i < 65; i += 1) {
      await supertest(app).get("/api/version").expect(200);
    }
  });

  it("exempts INTERNAL_API_TOKEN holders from the shared budget", async () => {
    const original = process.env.INTERNAL_API_TOKEN;
    process.env.INTERNAL_API_TOKEN = "secret";
    try {
      const app = buildServerApp();
      for (let i = 0; i < 65; i += 1) {
        await supertest(app)
          .get("/api/v1/seasons")
          .set(INTERNAL_TOKEN_HEADER, "secret")
          .expect(200);
      }
    } finally {
      if (original === undefined) {
        delete process.env.INTERNAL_API_TOKEN;
      } else {
        process.env.INTERNAL_API_TOKEN = original;
      }
    }
  });

  it("honors RATE_LIMIT_MAX from the environment", async () => {
    const original = process.env.RATE_LIMIT_MAX;
    process.env.RATE_LIMIT_MAX = "2";
    try {
      const app = buildServerApp();
      await supertest(app).get("/api/v1/seasons").expect(200);
      await supertest(app).get("/api/v1/seasons").expect(200);
      await supertest(app).get("/api/v1/seasons").expect(429);
    } finally {
      if (original === undefined) {
        delete process.env.RATE_LIMIT_MAX;
      } else {
        process.env.RATE_LIMIT_MAX = original;
      }
    }
  });
});
