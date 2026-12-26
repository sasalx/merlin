import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stringify } from "yaml";

import { createApp } from "#server/app";
import {
  parseConfiguration,
  readConfigurationFiles,
} from "#server/configuration/files";
import { fetchPublicResource } from "#server/http/publicHttp";
import type { Configuration } from "#shared/configuration";

vi.mock("#server/http/publicHttp", () => ({ fetchPublicResource: vi.fn() }));

const headers = {
  host: "homepage.test:3000",
  origin: "http://homepage.test:3000",
};
let directory: string;
let app: Awaited<ReturnType<typeof createApp>>;
const configuration: Configuration = {
  version: 2,
  title: "Merlin",
  tabs: [{ id: "home", name: "Home" }],
  feeds: [{ id: "news", url: "https://news.example/feed", refreshMinutes: 5 }],
};

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.mocked(fetchPublicResource)
    .mockReset()
    .mockResolvedValue({
      body: Buffer.from(
        "<rss><channel><title>News</title><item><title>Post</title><link>/post</link></item></channel></rss>",
      ),
      url: new URL("https://news.example/feed"),
    });
  directory = await mkdtemp(join(tmpdir(), "merlin-feeds-"));
  await mkdir(join(directory, "client"));
  await mkdir(join(directory, "client", "assets"));
  await writeFile(join(directory, "client", "favicon.svg"), "<svg/>");
  await writeFile(join(directory, "client", "merlin-logo.svg"), "<svg/>");
  await writeFile(
    join(directory, "client", "assets", "index-abcdefgh.js"),
    "export {};",
  );

  await writeFile(
    join(directory, "client", "assets", "index-abcdefgh.css"),
    "body{}",
  );
  await mkdir(join(directory, "data"));
  await writeFile(
    join(directory, "client", "index.html"),
    "<!doctype html><title>Merlin</title>",
  );

  await writeFile(
    join(directory, "data", "config.yaml"),
    stringify(configuration),
  );

  app = await createApp({
    host: "127.0.0.1",
    port: 3000,
    publicOrigin: headers.origin,
    clientDir: join(directory, "client"),
    dataDir: join(directory, "data"),
  });
});

afterEach(async () => {
  await app?.close();
  await rm(directory, { recursive: true, force: true });
  vi.useRealTimers();
});

describe("Configured feed API", () => {
  it("registers widget-owned sources on Save, shares their cache and removes them with the widget", async () => {
    const current = (
      await app.inject({ url: "/api/configuration", headers })
    ).json();

    current.configuration.tabs[0].widgets = [
      {
        id: "rss-widget",
        type: "rss",
        title: "News",
        showTitle: true,
        layout: { x: 0, y: 0, w: 6, h: 6 },
        sources: [
          {
            id: "rss-source-first",
            url: "https://news.example/feed",
            refreshMinutes: 5,
          },
          {
            id: "rss-source-second",
            url: "https://news.example/feed",
            refreshMinutes: 20,
            label: "Same feed",
            itemLimit: 5,
          },
        ],
        showSource: true,
        showTimestamp: true,
        showExcerpt: false,
        columns: [
          { sourceIds: ["rss-source-first"], itemLimit: 10 },
          { sourceIds: ["rss-source-second"], itemLimit: 10 },
        ],
      },
    ];

    const saved = await app.inject({
      method: "PUT",
      url: "/api/configuration",
      headers,
      payload: {
        configuration: current.configuration,
        revision: current.revision,
      },
    });
    const response = await app.inject({
      url: "/api/feeds/rss-source-first",
      headers,
    });

    expect(saved.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: "ready",
      items: [{ title: "Post" }],
    });
    expect(fetchPublicResource).toHaveBeenCalledOnce();
    expect(
      (
        await app.inject({ url: "/api/feeds/rss-source-second", headers })
      ).json(),
    ).toEqual(response.json());
    expect(fetchPublicResource).toHaveBeenCalledOnce();
    expect(
      (
        await readConfigurationFiles(
          join(directory, "data", "config.yaml"),
          join(directory, "data", "tabs"),
        )
      ).configuration.tabs[0]?.widgets?.[0],
    ).toHaveProperty("sources.1", {
      id: "rss-source-second",
      url: "https://news.example/feed",
      refreshMinutes: 20,
      label: "Same feed",
      itemLimit: 5,
    });
    current.configuration.tabs[0].widgets = [];
    expect(
      (
        await app.inject({
          method: "PUT",
          url: "/api/configuration",
          headers,
          payload: {
            configuration: current.configuration,
            revision: saved.json().revision,
          },
        })
      ).statusCode,
    ).toBe(200);

    expect(
      (await app.inject({ url: "/api/feeds/rss-source-first", headers }))
        .statusCode,
    ).toBe(404);

    expect(
      (await app.inject({ url: "/api/feeds/rss-source-second", headers }))
        .statusCode,
    ).toBe(404);
  });

  it("discovers manual feed changes on the server schedule without a client request", async () => {
    await writeFile(
      join(directory, "data", "config.yaml"),
      stringify({
        ...configuration,
        feeds: [
          ...configuration.feeds!,
          {
            id: "second",
            url: "https://other.example/feed",
            refreshMinutes: 5,
          },
        ],
      }),
    );
    await vi.advanceTimersByTimeAsync(30000);
    await vi.waitFor(() =>
      expect(fetchPublicResource).toHaveBeenCalledTimes(2),
    );

    expect(vi.mocked(fetchPublicResource).mock.calls[1]?.[0].href).toBe(
      "https://other.example/feed",
    );
  });

  it("returns normalized cached data by ID without a URL proxy or repeated fetch", async () => {
    const response = await app.inject({ url: "/api/feeds/news", headers });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: "ready",
      title: "News",
      items: [{ title: "Post", url: "https://news.example/post" }],
    });
    await app.inject({ url: "/api/feeds/news", headers });
    expect(fetchPublicResource).toHaveBeenCalledOnce();
    expect(
      (
        await app.inject({
          url: "/api/feeds/unknown?url=http://localhost/",
          headers,
        })
      ).statusCode,
    ).toBe(404);
    expect(fetchPublicResource).toHaveBeenCalledOnce();
    expect(
      (
        await app.inject({
          url: "/api/feeds/news",
          headers: { host: "evil.test" },
        })
      ).statusCode,
    ).toBe(403);

    expect(
      (
        await app.inject({
          url: "/api/feeds/news",
          headers: { ...headers, origin: "https://evil.test" },
        })
      ).statusCode,
    ).toBe(403);
  });

  it("persists feed changes, preserves them in page edits and removes obsolete cache entries", async () => {
    const current = (
      await app.inject({ url: "/api/configuration", headers })
    ).json();

    current.configuration.title = "Changed";
    expect(
      (
        await app.inject({
          method: "PUT",
          url: "/api/configuration",
          headers,
          payload: {
            configuration: current.configuration,
            revision: current.revision,
          },
        })
      ).statusCode,
    ).toBe(200);

    expect(
      (
        await readConfigurationFiles(
          join(directory, "data", "config.yaml"),
          join(directory, "data", "tabs"),
        )
      ).configuration.feeds,
    ).toEqual(configuration.feeds);

    await writeFile(
      join(directory, "data", "config.yaml"),
      stringify({ ...configuration, feeds: [] }),
    );

    expect(
      (await app.inject({ url: "/api/feeds/news", headers })).statusCode,
    ).toBe(404);
  });

  it.each(
    [
      [{ id: "news", url: "file:///tmp/feed", refreshMinutes: 5 }],
      [
        {
          id: "news",
          url: "https://user:pass@example.com/feed",
          refreshMinutes: 5,
        },
      ],
      [
        {
          id: "news",
          url: "https://news.example:9000/feed",
          refreshMinutes: 5,
        },
      ],
      [{ id: "news", url: "https://news.example/feed", refreshMinutes: 0 }],
      [...configuration.feeds!, ...configuration.feeds!],
    ].map((feeds) => [feeds]),
  )("rejects invalid feed configuration: %j", (feeds) => {
    expect(() =>
      parseConfiguration(stringify({ ...configuration, feeds })),
    ).toThrow();
  });
});
