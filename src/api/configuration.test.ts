import { afterEach, describe, expect, it, vi } from "vitest";

import { loadConfiguration, saveConfiguration } from "~/api/configuration";

afterEach(() => vi.unstubAllGlobals());

describe("Configuration response boundary", () => {
  it("sends a JSON save with its revision and validates the result", async () => {
    const configuration = {
      version: 2 as const,
      title: "Merlin",
      tabs: [{ id: "home", name: "Home" }],
    };
    const payload = { configuration, warning: null, revision: "b".repeat(64) };
    const fetchMock = vi.fn().mockResolvedValue(Response.json(payload));

    vi.stubGlobal("fetch", fetchMock);

    const update = { configuration, revision: "a".repeat(64) };
    const signal = new AbortController().signal;

    expect(await saveConfiguration(update, signal)).toEqual(payload);
    expect(fetchMock).toHaveBeenCalledWith("/api/configuration", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(update),
      signal,
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
    });
  });

  it("reports conflicts without requiring the error body to be trusted", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("conflict", { status: 409 })),
    );

    await expect(
      saveConfiguration(
        {
          configuration: {
            version: 2,
            title: "Merlin",
            tabs: [{ id: "home", name: "Home" }],
          },
          revision: "a".repeat(64),
        },
        new AbortController().signal,
      ),
    ).rejects.toThrow("Cancel and reload");
  });

  it("rejects duplicate tab identifiers in a successful JSON response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({
          configuration: {
            version: 2,
            title: "Merlin",
            tabs: [
              { id: "home", name: "One" },
              { id: "home", name: "Two" },
            ],
          },
          revision: "a".repeat(64),
          warning: null,
        }),
      ),
    );

    await expect(
      loadConfiguration(new AbortController().signal),
    ).rejects.toThrow("Could not read your settings");
  });

  it("accepts validated settings with a fallback warning", async () => {
    const payload = {
      configuration: {
        version: 2,
        title: "Avalon",
        tabs: [{ id: "home", name: "Home" }],
      },
      revision: "a".repeat(64),
      warning: "Using last valid settings.",
    };
    const fetchMock = vi.fn().mockResolvedValue(Response.json(payload));

    vi.stubGlobal("fetch", fetchMock);

    const signal = new AbortController().signal;

    expect(await loadConfiguration(signal)).toEqual(payload);
    expect(fetchMock).toHaveBeenCalledWith("/api/configuration", {
      signal,
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
    });
  });

  it.each([
    null,
    { configuration: { version: 2, title: "Avalon" }, warning: null },
    { configuration: { version: 1, title: false }, warning: null },
    {
      configuration: { version: 1, title: "Avalon", extra: true },
      warning: null,
    },
    { configuration: { version: 1, title: "Avalon" } },
    { configuration: { version: 1, title: "Avalon" }, warning: 123 },
  ])("rejects invalid response data: %j", async (payload) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(payload)));
    await expect(
      loadConfiguration(new AbortController().signal),
    ).rejects.toThrow("Could not read your settings");
  });

  it.each([
    new Response("<html>fallback</html>"),
    Response.json(
      { configuration: { version: 1, title: "Avalon" }, warning: null },
      { status: 503 },
    ),
  ])("rejects non-JSON and unsuccessful responses", async (response) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
    await expect(
      loadConfiguration(new AbortController().signal),
    ).rejects.toThrow("failed");
  });

  it("propagates cancellation", async () => {
    const controller = new AbortController();

    controller.abort();
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, options: RequestInit) => {
        options.signal?.throwIfAborted();
      }),
    );

    await expect(loadConfiguration(controller.signal)).rejects.toMatchObject({
      name: "AbortError",
    });
  });
});
