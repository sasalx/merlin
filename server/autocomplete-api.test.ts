import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { createApp } from "./app.ts";
import { fetchAutocompleteSuggestions } from "./autocomplete.ts";

vi.mock("./autocomplete.ts", () => ({ fetchAutocompleteSuggestions: vi.fn() }));

const origin = "http://merlin.test:3000";
const headers = { host: "merlin.test:3000", origin };
const payload = {
  widgetId: "search-test",
  engineId: "google",
  query: "cats & ice",
};
let directory: string;
let app: Awaited<ReturnType<typeof createApp>>;

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "merlin-autocomplete-api-"));
  await mkdir(join(directory, "client/assets"), { recursive: true });
  await writeFile(
    join(directory, "client/favicon.svg"),
    '<svg xmlns="http://www.w3.org/2000/svg"/>',
  );

  await writeFile(
    join(directory, "client/merlin-logo.svg"),
    '<svg xmlns="http://www.w3.org/2000/svg"/>',
  );
  await mkdir(join(directory, "data"));
  await writeFile(
    join(directory, "client/assets/index-abcdefgh.js"),
    "export {};",
  );

  await writeFile(
    join(directory, "client/assets/index-abcdefgh.css"),
    "body {}",
  );

  await writeFile(
    join(directory, "client/index.html"),
    "<!doctype html><title>Merlin</title>",
  );

  await writeFile(
    join(directory, "data/config.yaml"),
    JSON.stringify({
      version: 2,
      title: "Merlin",
      tabs: [
        {
          id: "home",
          name: "Home",
          widgets: [
            {
              id: "search-test",
              type: "search",
              title: "Search",
              placeholder: "Search",
              engine: "google",
              bangs: [],
              layout: { x: 0, y: 0, w: 6, h: 2 },
              engines: [
                {
                  id: "google",
                  name: "Google",
                  urlTemplate: "https://google.com/search?q={query}",
                  suggestionUrlTemplate: "https://provider.example/?q={query}",
                },
              ],
            },
          ],
        },
      ],
    }),
  );

  app = await createApp({
    host: "127.0.0.1",
    port: 3000,
    publicOrigin: origin,
    clientDir: join(directory, "client"),
    dataDir: join(directory, "data"),
  });
});

beforeEach(() => {
  vi.mocked(fetchAutocompleteSuggestions).mockReset();
});

afterAll(async () => {
  await app?.close();
  await rm(directory, { recursive: true, force: true });
});

describe("Configured autocomplete API", () => {
  it("uses the saved engine provider, encodes the query and returns non-cacheable phrases", async () => {
    vi.mocked(fetchAutocompleteSuggestions).mockResolvedValue([
      "cats & ice cream",
    ]);

    const response = await app.inject({
      method: "POST",
      url: "/api/autocomplete",
      headers,
      payload,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ suggestions: ["cats & ice cream"] });
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(vi.mocked(fetchAutocompleteSuggestions).mock.calls[0]![0].href).toBe(
      "https://provider.example/?q=cats%20%26%20ice",
    );
  });

  it("rejects history-only queries, arbitrary destinations, unknown settings and untrusted origins", async () => {
    for (const invalid of [
      { ...payload, query: "!! cats" },
      { ...payload, query: " " },
      { ...payload, query: "x".repeat(121) },
      { ...payload, url: "http://localhost/" },
    ]) {
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/api/autocomplete",
            headers,
            payload: invalid,
          })
        ).statusCode,
      ).toBe(400);
    }
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/autocomplete",
          headers,
          payload: { ...payload, widgetId: "unknown" },
        })
      ).statusCode,
    ).toBe(404);

    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/autocomplete",
          headers: { ...headers, origin: "https://evil.example" },
          payload,
        })
      ).statusCode,
    ).toBe(403);
    expect(fetchAutocompleteSuggestions).not.toHaveBeenCalled();
  });

  it("returns a provider failure without disclosing the query, URL or internal exception", async () => {
    vi.mocked(fetchAutocompleteSuggestions).mockRejectedValue(
      new Error("secret provider detail"),
    );

    const response = await app.inject({
      method: "POST",
      url: "/api/autocomplete",
      headers,
      payload,
    });

    expect(response.statusCode).toBe(502);
    expect(response.json()).toEqual({ error: "Autocomplete is unavailable." });
  });

  it("bounds concurrent provider work", async () => {
    const finishers: ((values: string[]) => void)[] = [];

    vi.mocked(fetchAutocompleteSuggestions).mockImplementation(
      () => new Promise((resolve) => finishers.push(resolve)),
    );

    const requests = Array.from({ length: 4 }, () =>
      app
        .inject({ method: "POST", url: "/api/autocomplete", headers, payload })
        .then((response) => response),
    );

    await vi.waitFor(() =>
      expect(fetchAutocompleteSuggestions).toHaveBeenCalledTimes(4),
    );

    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/autocomplete",
          headers,
          payload,
        })
      ).statusCode,
    ).toBe(503);
    finishers.forEach((finish) => finish([]));
    expect(
      (await Promise.all(requests)).every(
        (response) => response.statusCode === 200,
      ),
    ).toBe(true);
  });
});
