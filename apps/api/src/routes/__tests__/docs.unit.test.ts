import { describe, expect, it } from "vitest";
import supertest from "supertest";
import express from "express";
import {
  createDocsRouter,
  DOCS_CACHE_CONTROL,
  DOCS_PATH,
  OPENAPI_SPEC_PATH,
  SCALAR_SCRIPT,
} from "../docs";

const spec = "openapi: 3.1.0\ninfo:\n  title: Test API\n";

function createTestApp(
  overrides: Partial<Parameters<typeof createDocsRouter>[0]> = {},
) {
  const app = express();
  app.use(createDocsRouter({ spec, ...overrides }));
  return app;
}

describe("docs router", () => {
  it("serves the injected spec as cacheable YAML", async () => {
    const res = await supertest(createTestApp())
      .get(OPENAPI_SPEC_PATH)
      .expect(200);

    expect(res.headers["content-type"]).toMatch(/^application\/yaml/);
    expect(res.headers["cache-control"]).toBe(DOCS_CACHE_CONTROL);
    expect(res.text).toBe(spec);
  });

  it("serves an HTML page that loads Scalar with integrity and points at the spec", async () => {
    const res = await supertest(createTestApp()).get(DOCS_PATH).expect(200);

    expect(res.headers["content-type"]).toMatch(/^text\/html/);
    expect(res.headers["cache-control"]).toBe(DOCS_CACHE_CONTROL);
    expect(res.text).toContain(`src="${SCALAR_SCRIPT.src}"`);
    expect(res.text).toContain(`integrity="${SCALAR_SCRIPT.integrity}"`);
    expect(res.text).toContain(`"url":"${OPENAPI_SPEC_PATH}"`);
  });

  it("uses an injected script source and title", async () => {
    const res = await supertest(
      createTestApp({
        title: "Custom <Docs>",
        script: { src: "https://cdn.example/scalar.js", integrity: "sha384-abc" },
      }),
    )
      .get(DOCS_PATH)
      .expect(200);

    expect(res.text).toContain("<title>Custom &lt;Docs&gt;</title>");
    expect(res.text).toContain('src="https://cdn.example/scalar.js"');
    expect(res.text).toContain('integrity="sha384-abc"');
  });
});
