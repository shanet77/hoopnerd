import { readFileSync } from "fs";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import supertest from "supertest";
import type { Express } from "express";
import { createInMemoryRepositories } from "@repo/database";
import { createServer } from "../server";

describe("API docs", () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalCorsOrigin = process.env.CORS_ORIGIN;
  let app: Express;

  beforeAll(() => {
    process.env.NODE_ENV = "production";
    process.env.CORS_ORIGIN = "https://hoopnerd.xyz";
    app = createServer({ repositories: createInMemoryRepositories() }).app;
  });

  afterAll(() => {
    process.env.NODE_ENV = originalNodeEnv;
    process.env.CORS_ORIGIN = originalCorsOrigin;
  });

  it("serves the bundled OpenAPI spec to any origin", async () => {
    const bundled = readFileSync(
      path.resolve(__dirname, "../../openapi.yaml"),
      "utf8",
    );

    const res = await supertest(app)
      .get("/openapi.yaml")
      .set("Origin", "https://consumer.example")
      .expect(200);

    expect(res.headers["access-control-allow-origin"]).toBe("*");
    expect(res.text).toBe(bundled);
  });

  it("serves the docs page", async () => {
    const res = await supertest(app).get("/docs").expect(200);

    expect(res.headers["content-type"]).toMatch(/^text\/html/);
    expect(res.text).toContain("Scalar.createApiReference");
  });
});
