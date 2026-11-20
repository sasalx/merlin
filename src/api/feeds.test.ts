import { afterEach, describe, expect, it, vi } from "vitest";

import { loadFeedSnapshot } from "./feeds";
import type { FeedSnapshot } from "~shared/feeds";

const snapshot: FeedSnapshot = {
  status: "ready",
  title: "Feed",
  updatedAt: "2026-11-13T12:00:00Z",
  error: null,
  items: [
    {
      id: "first",
      title: "First",
      url: "https://example.com/article",
      publishedAt: null,
      excerpt: "Text",
    },
  ],
};

afterEach(() => vi.unstubAllGlobals());

function mockFeedResponse(
  payload: unknown,
  status = 200,
  contentType = "application/json",
) {
  const request = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(payload), {
      status,
      headers: { "content-type": contentType },
    }),
  );

  vi.stubGlobal("fetch", request);
  return request;
}

describe("Feed client boundary", () => {
  it("requests only the configured ID and forwards cancellation", async () => {
    const request = mockFeedResponse(snapshot);
    const signal = new AbortController().signal;

    expect(await loadFeedSnapshot("rss/first", signal)).toEqual(snapshot);
    expect(request).toHaveBeenCalledWith(
      "/api/feeds/rss%2Ffirst",
      expect.objectContaining({
        signal,
        credentials: "omit",
        redirect: "error",
        cache: "no-store",
      }),
    );
  });

  it.each([
    {
      ...snapshot,
      items: [{ ...snapshot.items[0], url: "javascript:alert(1)" }],
    },
    {
      ...snapshot,
      items: [{ ...snapshot.items[0], url: "https://user:pass@example.com/" }],
    },
    { ...snapshot, items: [{ ...snapshot.items[0], publishedAt: "invalid" }] },
    { ...snapshot, updatedAt: "invalid" },
    { ...snapshot, status: "unknown" },
    {
      ...snapshot,
      items: Array.from({ length: 101 }, () => snapshot.items[0]),
    },
  ])("rejects malformed or unsafe snapshots: %j", async (payload) => {
    mockFeedResponse(payload);
    await expect(
      loadFeedSnapshot("rss", new AbortController().signal),
    ).rejects.toThrow("invalid");
  });

  it("rejects unavailable or non-JSON responses", async () => {
    for (const [status, contentType] of [
      [503, "application/json"],
      [200, "text/html"],
    ] as const) {
      mockFeedResponse(snapshot, status, contentType);
      await expect(
        loadFeedSnapshot("rss", new AbortController().signal),
      ).rejects.toThrow("unavailable");
    }
  });
});
