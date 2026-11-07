import { afterEach, describe, expect, it, vi } from "vitest";

import { checkHealth } from "~/api/health";

describe("health check", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("accepts a healthy JSON response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({ status: "ok" })),
    );

    await expect(
      checkHealth(new AbortController().signal),
    ).resolves.toBeUndefined();
  });

  it.each([null, [], {}, { status: "error" }, { status: true }])(
    "rejects invalid health data %j",
    async (payload) => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(payload)));
      await expect(checkHealth(new AbortController().signal)).rejects.toThrow(
        /invalid/,
      );
    },
  );

  it("does not treat an HTML fallback as health", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("<html>fallback</html>")),
    );

    await expect(checkHealth(new AbortController().signal)).rejects.toThrow(
      /unsuccessful/,
    );
  });

  it("rejects an unhealthy HTTP status even if the body claims success", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(Response.json({ status: "ok" }, { status: 503 })),
    );

    await expect(checkHealth(new AbortController().signal)).rejects.toThrow(
      /unsuccessful/,
    );
  });

  it("reports network failures and cancellation as failure", async () => {
    const controller = new AbortController();

    controller.abort();
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, options: RequestInit) => {
        options.signal?.throwIfAborted();
        throw new TypeError("Network unavailable");
      }),
    );

    await expect(checkHealth(controller.signal)).rejects.toMatchObject({
      name: "AbortError",
    });

    await expect(checkHealth(new AbortController().signal)).rejects.toThrow(
      "Network unavailable",
    );
  });
});
