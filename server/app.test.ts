import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createApp } from "./app.ts";

describe("Production HTTP boundary", () => {
  let directory: string;
  let app: Awaited<ReturnType<typeof createApp>>;
  const headers = { host: "homepage.test:3000" };

  beforeAll(async () => {
    directory = await mkdtemp(join(tmpdir(), "homepage-http-"));
    const clientDir = join(directory, "client");
    await mkdir(join(clientDir, "assets"), { recursive: true });
    await mkdir(join(directory, "data"));
    await writeFile(
      join(directory, "data", "private.yaml"),
      "secret: must-not-be-served",
    );
    await writeFile(
      join(clientDir, "index.html"),
      "<!doctype html><title>Homepage</title>",
    );
    await writeFile(
      join(clientDir, "favicon.svg"),
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
    );
    await writeFile(
      join(clientDir, "merlin-logo.svg"),
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
    );
    await writeFile(
      join(clientDir, "assets", "index-abcdefgh.js"),
      'console.log("fixture");',
    );
    await writeFile(
      join(clientDir, "assets", "index-abcdefgh.css"),
      "body { color: white; }",
    );
    await writeFile(join(clientDir, ".env"), "secret=must-not-be-served");
    await writeFile(
      join(clientDir, "assets", "index-abcdefgh.js.map"),
      "private source map",
    );
    await symlink(
      join(directory, "data", "private.yaml"),
      join(clientDir, "assets", "private-abcdefgh.js"),
    );
    app = await createApp({
      host: "127.0.0.1",
      port: 3000,
      publicOrigin: "http://homepage.test:3000",
      clientDir,
      dataDir: join(directory, "data"),
    });
    await app.ready();
  });

  afterAll(async () => {
    await app?.close();
    if (directory) await rm(directory, { recursive: true, force: true });
  });

  it("returns bounded, non-cacheable health without internal paths", async () => {
    const response = await app.inject({ url: "/api/health", headers });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ok" });
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("serves validated configuration and observes manual edits without restarting", async () => {
    const filePath = join(directory, "data", "config.yaml");
    await writeFile(filePath, "# Private comment\nversion: 1\ntitle: Avalon\n");
    const response = await app.inject({ url: "/api/configuration", headers });
    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.json()).toEqual({
      configuration: { version: 1, title: "Avalon" },
      warning: null,
    });
    expect(response.body).not.toContain("Private comment");
    await writeFile(filePath, "version: 99\ntitle: Invalid\n");
    const fallback = await app.inject({ url: "/api/configuration", headers });
    expect(fallback.json().configuration.title).toBe("Avalon");
    expect(fallback.json().warning).toContain("last valid");
    await writeFile(filePath, "version: 1\ntitle: Merlin\n");
    expect(
      (await app.inject({ url: "/api/configuration", headers })).json().warning,
    ).toBeNull();
  });

  it("protects configuration with the same origin policy and provides no save route", async () => {
    expect(
      (
        await app.inject({
          url: "/api/configuration",
          headers: { host: "evil.test" },
        })
      ).statusCode,
    ).toBe(403);
    for (const method of ["POST", "PUT", "PATCH", "DELETE"] as const) {
      expect(
        (await app.inject({ method, url: "/api/configuration", headers }))
          .statusCode,
      ).toBe(404);
    }
    expect(
      (await app.inject({ url: "/config.yaml", headers })).statusCode,
    ).toBe(404);
  });

  it("serves HTML and hashed assets with appropriate content and cache headers", async () => {
    for (const url of ["/", "/index.html", "/?reload=1"]) {
      const response = await app.inject({ url, headers });
      expect(response.statusCode).toBe(200);
      expect(response.body).toContain("<title>Homepage</title>");
      expect(response.headers["content-type"]).toContain("text/html");
      expect(response.headers["cache-control"]).toBe("no-cache");
    }
    for (const [extension, contentType] of [
      ["js", "text/javascript"],
      ["css", "text/css"],
    ]) {
      const response = await app.inject({
        url: `/assets/index-abcdefgh.${extension}`,
        headers,
      });
      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toContain(contentType);
      expect(response.headers["cache-control"]).toContain("immutable");
    }
  });

  it("supports HEAD without an asset body", async () => {
    const response = await app.inject({ method: "HEAD", url: "/", headers });
    expect(response.statusCode).toBe(200);
    expect(response.body).toBe("");
    expect(Number(response.headers["content-length"])).toBeGreaterThan(0);
  });

  it.each(["/", "/api/health", "/not-found"])(
    "sets restrictive response headers on %s",
    async (url) => {
      const response = await app.inject({ url, headers });
      expect(response.headers["content-security-policy"]).toContain(
        "default-src 'none'",
      );
      expect(response.headers["content-security-policy"]).toContain(
        "script-src 'self'",
      );
      expect(response.headers["content-security-policy"]).toContain(
        "frame-ancestors 'none'",
      );
      expect(response.headers["content-security-policy"]).not.toMatch(
        /unsafe-inline|unsafe-eval/,
      );
      expect(response.headers["x-content-type-options"]).toBe("nosniff");
      expect(response.headers["x-frame-options"]).toBe("DENY");
      expect(response.headers["referrer-policy"]).toBe("no-referrer");
      expect(response.headers["permissions-policy"]).toContain("microphone=()");
      expect(response.headers["cross-origin-resource-policy"]).toBe(
        "same-origin",
      );
    },
  );

  it.each([
    { host: "evil.test:3000" },
    { host: "homepage.test.evil.test:3000" },
    { host: "homepage.test" },
    { host: "evil.test", "x-forwarded-host": "homepage.test:3000" },
    { ...headers, origin: "http://evil.test" },
    { ...headers, origin: "http://homepage.test:3000.evil.test" },
    { ...headers, origin: "null" },
    { ...headers, "sec-fetch-site": "cross-site" },
  ])("rejects hostile authority/origin headers: %j", async (requestHeaders) => {
    const response = await app.inject({
      url: "/api/health",
      headers: requestHeaders,
    });
    expect(response.statusCode).toBe(403);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("accepts the configured same origin without trusting forwarded values", async () => {
    const response = await app.inject({
      url: "/api/health",
      headers: {
        ...headers,
        origin: "http://homepage.test:3000",
        "x-forwarded-host": "evil.test",
      },
    });
    expect(response.statusCode).toBe(200);
  });

  it.each([
    "/.env",
    "/package.json",
    "/data/private.yaml",
    "/../data/private.yaml",
    "/%2e%2e/data/private.yaml",
    "/assets/%2e%2e/%2e%2e/data/private.yaml",
    "/assets/index-abcdefgh.js.map",
    "/assets/private-abcdefgh.js",
    "/assets/missing.js",
    "/api/missing",
    "/arbitrary-page",
  ])(
    "does not expose files or replace missing paths with HTML: %s",
    async (url) => {
      const response = await app.inject({ url, headers });
      expect(response.statusCode).toBe(404);
      expect(response.body).not.toContain("must-not-be-served");
      expect(response.headers["cache-control"]).toBe("no-store");
      expect(response.headers["content-type"]).toContain("application/json");
    },
  );

  it.each(["POST", "PUT", "DELETE", "OPTIONS"] as const)(
    "has no mutation or CORS preflight route for %s",
    async (method) => {
      const response = await app.inject({
        method,
        url: "/api/health",
        headers,
      });
      expect(response.statusCode).toBe(404);
      expect(response.headers["access-control-allow-origin"]).toBeUndefined();
    },
  );

  it("fails startup instead of reporting healthy when the build is missing", async () => {
    await expect(
      createApp({
        host: "127.0.0.1",
        port: 3000,
        publicOrigin: "http://localhost:3000",
        dataDir: directory,
        clientDir: join(directory, "missing"),
      }),
    ).rejects.toThrow();
  });
});
