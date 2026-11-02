import { afterEach, describe, expect, it, vi } from "vitest";

import { loadConfiguration } from "~/api/configuration";

afterEach(() => vi.unstubAllGlobals());

describe("Configuration response boundary", () => {
  it("accepts validated settings with a fallback warning", async () => {
    const payload = {
      configuration: { version: 1, title: "Avalon" },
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
    ).rejects.toThrow("invalid");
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
