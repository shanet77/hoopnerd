import { readFileSync } from "fs";
import path from "path";
import { beforeAll, describe, expect, it } from "vitest";
import supertest from "supertest";
import type { Express } from "express";
import { createInMemoryRepositories } from "@repo/database";
import { createServer } from "../server";
import { loadConfig } from "../config";

describe("API docs", () => {
  let app: Express;

  beforeAll(() => {
    app = createServer({
      config: loadConfig({
        NODE_ENV: "production",
        CORS_ORIGIN: "https://hoopnerd.xyz",
      }),
      repositories: createInMemoryRepositories(),
    }).app;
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
