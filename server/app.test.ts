import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createApp } from "./app.ts";
import {
  type ConfigurationResponse,
  maximumSaveConfigurationBytes,
} from "#shared/configuration";

describe("Production HTTP boundary", () => {
  let directory: string;
  let app: Awaited<ReturnType<typeof createApp>>;
  const headers = { host: "127.0.0.1:3000" };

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

      clientDir,
      dataDir: join(directory, "data"),
    });
    await app.ready();
  });

  afterAll(async () => {
    await app?.close();
    if (directory) {
      await rm(directory, { recursive: true, force: true });
    }
  });

  describe("Default local network access", () => {
    let lanApp: Awaited<ReturnType<typeof createApp>>;

    beforeAll(async () => {
      lanApp = await createApp({
        host: "0.0.0.0",
        port: 3000,
        clientDir: join(directory, "client"),
        dataDir: join(directory, "lan-data"),
      });
    });

    afterAll(async () => {
      await lanApp?.close();
    });

    it("loads and saves from a LAN IP on the published port with no configured URL", async () => {
      const lanHeaders = { host: "192.168.1.20:4316" };
      const homepage = await lanApp.inject({ url: "/", headers: lanHeaders });
      const loaded = await lanApp.inject({
        url: "/api/configuration",
        headers: lanHeaders,
      });

      expect(homepage.statusCode).toBe(200);
      expect(loaded.statusCode).toBe(200);

      const { configuration, revision } = loaded.json<ConfigurationResponse>();
      const saved = await lanApp.inject({
        method: "PUT",
        url: "/api/configuration",
        headers: { ...lanHeaders, origin: "http://192.168.1.20:4316" },
        payload: {
          configuration: { ...configuration, title: "LAN" },
          revision,
        },
      });

      expect(saved.statusCode).toBe(200);
      expect(saved.json<ConfigurationResponse>().configuration.title).toBe(
        "LAN",
      );
    });

    it.each([
      { host: "192.168.1.20:3000", origin: "https://example.test" },
      { host: "192.168.1.20:3000", origin: "http://192.168.1.20:4316" },
      { host: "192.168.1.20:3000" },
      { host: "example.test:3000", origin: "http://example.test:3000" },
      { host: "8.8.8.8:3000", origin: "http://8.8.8.8:3000" },
    ])(
      "rejects unauthorized writes in default LAN mode: $host $origin",
      async (requestHeaders) => {
        const saved = await lanApp.inject({
          method: "PUT",
          url: "/api/configuration",
          headers: requestHeaders,
          payload: {},
        });

        expect(saved.statusCode).toBe(403);
      },
    );
  });

  it("returns bounded, non-cacheable health without internal paths", async () => {
    const response = await app.inject({ url: "/api/health", headers });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ok" });
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("serves a stored background as WebP and refuses links outside background storage", async () => {
    const id = "1".repeat(32);
    const symlinkId = "2".repeat(32);
    const backgrounds = join(directory, "data", "backgrounds");
    const image = Buffer.from(
      "UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AA/v89WAAAAA==",
      "base64",
    );

    await writeFile(join(backgrounds, `${id}.webp`), image);
    await symlink(
      join(directory, "data", "private.yaml"),
      join(backgrounds, `${symlinkId}.webp`),
    );

    const response = await app.inject({
      url: `/api/backgrounds/${id}`,
      headers,
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toBe("image/webp");
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.rawPayload).toEqual(image);
    expect(
      (await app.inject({ url: `/api/backgrounds/${symlinkId}`, headers }))
        .statusCode,
    ).toBe(404);

    expect(
      (
        await app.inject({
          url: "/api/backgrounds/%2e%2e%2fprivate.yaml",
          headers,
        })
      ).statusCode,
    ).toBe(400);
  });

  it("decodes backgrounds before serving them and rejects invalid uploads", async () => {
    const png = await sharp({
      create: { width: 16, height: 10, channels: 3, background: "#28536b" },
    })
      .png()
      .toBuffer();
    const oversizedDimensions = await sharp({
      create: { width: 4097, height: 1, channels: 3, background: "#28536b" },
    })
      .png()
      .toBuffer();
    const uploadHeaders = {
      ...headers,
      origin: "http://127.0.0.1:3000",
      "content-type": "image/png",
    };
    const original = await app.inject({ url: "/api/configuration", headers });

    for (const [payload, type, status] of [
      [Buffer.from("<svg/>"), "image/png", 415],
      [png, "image/jpeg", 415],
      [png.subarray(0, 25), "image/png", 422],
      [oversizedDimensions, "image/png", 422],
      [Buffer.alloc(8 * 1024 * 1024 + 1), "image/png", 413],
    ] as const) {
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/api/backgrounds",
            headers: { ...uploadHeaders, "content-type": type },
            payload,
          })
        ).statusCode,
      ).toBe(status);
    }

    const upload = await app.inject({
      method: "POST",
      url: "/api/backgrounds",
      headers: uploadHeaders,
      payload: png,
    });

    expect(upload.statusCode).toBe(201);

    const image = await app.inject({
      url: `/api/backgrounds/${upload.json().id}`,
      headers,
    });

    expect(image.headers["content-type"]).toBe("image/webp");
    expect(await sharp(image.rawPayload).metadata()).toMatchObject({
      format: "webp",
      width: 16,
      height: 10,
    });

    expect(
      (await app.inject({ url: "/api/configuration", headers })).json(),
    ).toEqual(original.json());
  });

  it("serves validated configuration and observes manual edits without restarting", async () => {
    const filePath = join(directory, "data", "config.yaml");

    await writeFile(
      filePath,
      "# Private comment\nversion: 2\ntitle: Avalon\ntabs:\n  - id: home\n    name: Home\n",
    );

    const response = await app.inject({ url: "/api/configuration", headers });

    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.json()).toEqual({
      configuration: {
        version: 2,
        title: "Avalon",
        tabs: [{ id: "home", name: "Home" }],
      },
      revision: expect.stringMatching(/^[a-f0-9]{64}$/),
      warning: null,
    });
    expect(response.body).not.toContain("Private comment");
    await writeFile(filePath, "version: 99\ntitle: Invalid\n");

    const fallback = await app.inject({ url: "/api/configuration", headers });

    expect(fallback.json().configuration.title).toBe("Avalon");
    expect(fallback.json().warning).toContain("last valid");
    await writeFile(
      filePath,
      "version: 2\ntitle: Merlin\ntabs:\n  - id: home\n    name: Home\n",
    );

    expect(
      (await app.inject({ url: "/api/configuration", headers })).json().warning,
    ).toBeNull();
  });

  it("protects configuration with the same origin policy and only provides the PUT save route", async () => {
    expect(
      (
        await app.inject({
          url: "/api/configuration",
          headers: { host: "evil.test" },
        })
      ).statusCode,
    ).toBe(403);
    for (const method of ["POST", "PATCH", "DELETE"] as const) {
      expect(
        (
          await app.inject({
            method,
            url: "/api/configuration",
            headers: { ...headers, origin: "http://127.0.0.1:3000" },
          })
        ).statusCode,
      ).toBe(404);
    }
    expect(
      (await app.inject({ url: "/config.yaml", headers })).statusCode,
    ).toBe(404);
  });

  it("rejects unsafe engine templates through the HTTP API without changing saved settings", async () => {
    const requestHeaders = { ...headers, origin: "http://127.0.0.1:3000" };
    const original = (
      await app.inject({ url: "/api/configuration", headers })
    ).json();
    const payload = {
      revision: original.revision,
      configuration: {
        version: 2,
        title: "Merlin",
        tabs: [
          {
            id: "home",
            name: "Home",
            widgets: [
              {
                bangs: [],

                id: "search-unsafe",
                type: "search",
                title: "Search",
                engine: "custom",
                placeholder: "Find",
                layout: { x: 0, y: 0, w: 6, h: 2 },
                engines: [
                  {
                    id: "custom",
                    name: "Custom",
                    urlTemplate: "javascript:alert('{query}')",
                  },
                ],
              },
            ],
          },
        ],
      },
    };
    const response = await app.inject({
      method: "PUT",
      url: "/api/configuration",
      headers: requestHeaders,
      payload,
    });

    expect(response.statusCode).toBe(400);
    expect(
      (await app.inject({ url: "/api/configuration", headers })).json()
        .revision,
    ).toBe(original.revision);
  });

  it("rejects unknown theme colors and values outside the hex format", async () => {
    const original = (
      await app.inject({ url: "/api/configuration", headers })
    ).json();

    for (const theme of [
      { accent: "#abc" },
      { text: "rgb(255 255 255)" },
      { background: "#abcdef\n" },
      { "unknown-color": "#abcdef" },
    ]) {
      const response = await app.inject({
        method: "PUT",
        url: "/api/configuration",
        headers: { ...headers, origin: "http://127.0.0.1:3000" },
        payload: {
          revision: original.revision,
          configuration: { ...original.configuration, theme },
        },
      });

      expect(response.statusCode).toBe(400);
    }
    expect(
      (await app.inject({ url: "/api/configuration", headers })).json(),
    ).toEqual(original);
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

  it("serves direct links and refreshes only for known tab pages", async () => {
    const filePath = join(directory, "data", "config.yaml");

    await writeFile(
      filePath,
      "version: 2\ntitle: Merlin\ntabs:\n  - id: home\n    name: Home\n  - id: work\n    name: Work\n",
    );
    for (const url of ["/home", "/work", "/work?reload=1"]) {
      const response = await app.inject({ url, headers });

      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toContain("text/html");
      expect(response.headers["cache-control"]).toBe("no-cache");
    }

    const head = await app.inject({
      method: "HEAD",
      url: "/work",
      headers,
    });

    expect(head.statusCode).toBe(200);
    expect(head.body).toBe("");
    for (const url of ["/unknown", "/work/extra", "/%252e%252e", "/.env"]) {
      expect((await app.inject({ url, headers })).statusCode).toBe(404);
    }
    await writeFile(
      filePath,
      "version: 2\ntitle: Merlin\ntabs:\n  - id: home\n    name: Home\n",
    );
    expect((await app.inject({ url: "/work", headers })).statusCode).toBe(404);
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

      expect(response.headers["content-security-policy"]).toContain(
        "form-action http: https:",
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
    { host: "evil.test", "x-forwarded-host": "127.0.0.1:3000" },
    { ...headers, origin: "http://evil.test" },
    { ...headers, origin: "http://127.0.0.1:3000.evil.test" },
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

  it("accepts the same local origin without trusting forwarded values", async () => {
    const response = await app.inject({
      url: "/api/health",
      headers: {
        ...headers,
        origin: "http://127.0.0.1:3000",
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
        headers: { ...headers, origin: "http://127.0.0.1:3000" },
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

        dataDir: directory,
        clientDir: join(directory, "missing"),
      }),
    ).rejects.toThrow();
  });

  it("saves tabs, returns a new revision and rejects a second stale browser", async () => {
    const loaded = (
      await app.inject({ url: "/api/configuration", headers })
    ).json();
    const payload = {
      revision: loaded.revision,
      configuration: {
        ...loaded.configuration,
        tabs: [
          { id: "work", name: "Work" },
          { id: "home", name: "Home" },
        ],
      },
    };
    const saveHeaders = { ...headers, origin: "http://127.0.0.1:3000" };
    const results = await Promise.all([
      app.inject({
        method: "PUT",
        url: "/api/configuration",
        headers: saveHeaders,
        payload,
      }),
      app.inject({
        method: "PUT",
        url: "/api/configuration",
        headers: saveHeaders,
        payload: {
          ...payload,
          configuration: { ...payload.configuration, title: "Other window" },
        },
      }),
    ]);

    expect(results.map((response) => response.statusCode).sort()).toEqual([
      200, 409,
    ]);

    const successful = results.find((response) => response.statusCode === 200)!;

    expect(successful.headers["cache-control"]).toBe("no-store");
    expect(successful.json().revision).not.toBe(loaded.revision);

    const conflict = results.find((response) => response.statusCode === 409)!;

    expect(conflict.json().error).toContain("reload");
  });

  it.each([
    {},
    { origin: "http://evil.test" },
    { origin: "null" },
    { origin: "http://127.0.0.1:3000", "sec-fetch-site": "cross-site" },
    {
      origin: "http://127.0.0.1:3000",
      host: "evil.test",
      "x-forwarded-host": "127.0.0.1:3000",
    },
  ])("rejects untrusted or missing save origin: %j", async (extraHeaders) => {
    const response = await app.inject({
      method: "PUT",
      url: "/api/configuration",
      headers: { ...headers, ...extraHeaders },
      payload: {},
    });

    expect(response.statusCode).toBe(403);
  });

  it("rejects malformed, oversized and non-JSON updates without changing disk", async () => {
    const loaded = (
      await app.inject({ url: "/api/configuration", headers })
    ).json();
    const saveHeaders = { ...headers, origin: "http://127.0.0.1:3000" };

    for (const configuration of [
      { ...loaded.configuration, extra: true },
      { ...loaded.configuration, title: 123 },
      { ...loaded.configuration, tabs: [] },
      {
        ...loaded.configuration,
        tabs: [
          { id: "home", name: "One" },
          { id: "home", name: "Two" },
        ],
      },
    ]) {
      const result = await app.inject({
        method: "PUT",
        url: "/api/configuration",
        headers: saveHeaders,
        payload: { configuration, revision: loaded.revision },
      });

      expect(result.statusCode).toBe(400);
    }

    const oversized = await app.inject({
      method: "PUT",
      url: "/api/configuration",
      headers: saveHeaders,
      payload: {
        revision: loaded.revision,
        configuration: {
          ...loaded.configuration,
          title: "a".repeat(maximumSaveConfigurationBytes),
        },
      },
    });

    expect(oversized.statusCode).toBe(413);

    const plainText = await app.inject({
      method: "PUT",
      url: "/api/configuration",
      headers: { ...saveHeaders, "content-type": "text/plain" },
      payload: "not JSON",
    });

    expect(plainText.statusCode).toBe(400);

    const current = (
      await app.inject({ url: "/api/configuration", headers })
    ).json();

    expect(current.revision).toBe(loaded.revision);
  });
});
