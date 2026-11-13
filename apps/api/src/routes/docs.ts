import { Router, Request, Response } from "express";

export const DOCS_PATH = "/docs";
export const OPENAPI_SPEC_PATH = "/openapi.yaml";
export const DOCS_CACHE_CONTROL = "public, max-age=300";

export const SCALAR_SCRIPT = {
  src: "https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.75.0/dist/browser/standalone.js",
  integrity:
    "sha384-xgelKlDcc+BYp0O+ZYzFesLnWCgGpEbXVVZWNQT6WyZYygN01tbEMygnjPXb5OPI",
};

type ScriptSource = {
  src: string;
  integrity: string;
};

type DocsRouterDependencies = {
  spec: string;
  title?: string;
  script?: ScriptSource;
};

export function createDocsRouter(dependencies: DocsRouterDependencies): Router {
  const router = Router();
  const {
    spec,
    title = "HoopNerd Public NBA API",
    script = SCALAR_SCRIPT,
  } = dependencies;
  const page = renderDocsPage({ title, script, specUrl: OPENAPI_SPEC_PATH });

  router.get(OPENAPI_SPEC_PATH, (_req: Request, res: Response) => {
    res
      .set("Cache-Control", DOCS_CACHE_CONTROL)
      .type("application/yaml")
      .send(spec);
  });

  router.get(DOCS_PATH, (_req: Request, res: Response) => {
    res.set("Cache-Control", DOCS_CACHE_CONTROL).type("html").send(page);
  });

  return router;
}

function renderDocsPage({
  title,
  script,
  specUrl,
}: {
  title: string;
  script: ScriptSource;
  specUrl: string;
}): string {
  const config = JSON.stringify({ url: specUrl }).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
  </head>
  <body>
    <div id="app"></div>
    <script src="${escapeHtml(script.src)}" integrity="${escapeHtml(script.integrity)}" crossorigin="anonymous"></script>
    <script>Scalar.createApiReference("#app", ${config});</script>
  </body>
</html>
`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
