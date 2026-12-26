import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createFeedService } from "./service.ts";
import { fetchPublicResource } from "#server/http/publicHttp";

vi.mock("#server/http/publicHttp", () => ({ fetchPublicResource: vi.fn() }));

const response = {
  body: Buffer.from(
    "<rss><channel><title>News</title><item><title>Post</title><link>https://news.example/post</link></item></channel></rss>",
  ),
  url: new URL("https://news.example/feed"),
};
const source = {
  id: "news",
  url: "https://news.example/feed",
  refreshMinutes: 5,
};
let service: ReturnType<typeof createFeedService>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(fetchPublicResource).mockReset().mockResolvedValue(response);
  service = createFeedService();
});

afterEach(async () => {
  await service.close();
  vi.useRealTimers();
});

describe("Shared feed cache and refreshes", () => {
  it("deduplicates sources by URL and reuses cached results until due", async () => {
    service.configureFeeds([source, { ...source, id: "same" }]);
    expect(service.getFeedSnapshot("news")?.status).toBe("loading");
    await vi.waitFor(() =>
      expect(service.getFeedSnapshot("news")?.status).toBe("ready"),
    );
    service.configureFeeds([source, { ...source, id: "same" }]);
    expect(fetchPublicResource).toHaveBeenCalledOnce();
    expect(service.getFeedSnapshot("same")).toEqual(
      service.getFeedSnapshot("news"),
    );
    vi.advanceTimersByTime(300000);
    service.refreshDueFeeds();
    await vi.waitFor(() =>
      expect(fetchPublicResource).toHaveBeenCalledTimes(2),
    );
  });

  it("keeps stale content on failure and recovers independently of a broken feed", async () => {
    service.configureFeeds([source]);
    await vi.waitFor(() =>
      expect(service.getFeedSnapshot("news")?.status).toBe("ready"),
    );
    vi.mocked(fetchPublicResource).mockRejectedValue(new Error("offline"));
    vi.advanceTimersByTime(300000);
    service.configureFeeds([
      source,
      { ...source, id: "broken", url: "https://broken.example/feed" },
    ]);

    await vi.waitFor(() =>
      expect(service.getFeedSnapshot("news")?.status).toBe("stale"),
    );
    expect(service.getFeedSnapshot("news")?.items).toHaveLength(1);
    expect(service.getFeedSnapshot("broken")?.status).toBe("error");
    vi.mocked(fetchPublicResource).mockResolvedValue(response);
    vi.advanceTimersByTime(300000);
    service.refreshDueFeeds();
    await vi.waitFor(() =>
      expect(service.getFeedSnapshot("broken")?.status).toBe("ready"),
    );
  });

  it("caps concurrency at three, cancels removed feeds and ignores late results", async () => {
    const complete: (() => void)[] = [];
    const signals: AbortSignal[] = [];

    vi.mocked(fetchPublicResource).mockImplementation(
      (_url, options) =>
        new Promise((resolve) => {
          signals.push(options.signal);
          complete.push(() => resolve(response));
        }),
    );

    service.configureFeeds(
      Array.from({ length: 5 }, (_, index) => ({
        ...source,
        id: `feed-${index}`,
        url: `https://news.example/${index}`,
      })),
    );
    expect(fetchPublicResource).toHaveBeenCalledTimes(3);
    complete[0]!();
    await vi.waitFor(() =>
      expect(fetchPublicResource).toHaveBeenCalledTimes(4),
    );
    service.configureFeeds([]);
    expect(signals.slice(1).every((signal) => signal.aborted)).toBe(true);
    complete.forEach((resolve) => resolve());
    await service.close();
    expect(service.getFeedSnapshot("feed-0")).toBeNull();
    expect(fetchPublicResource).toHaveBeenCalledTimes(4);
  });

  it("uses changed intervals and new URLs without serving old content", async () => {
    service.configureFeeds([source]);
    await vi.waitFor(() =>
      expect(service.getFeedSnapshot("news")?.status).toBe("ready"),
    );
    service.configureFeeds([{ ...source, refreshMinutes: 10 }]);
    vi.advanceTimersByTime(300000);
    service.refreshDueFeeds();
    expect(fetchPublicResource).toHaveBeenCalledOnce();
    service.configureFeeds([{ ...source, url: "https://other.example/feed" }]);
    expect(service.getFeedSnapshot("news")?.items).toEqual([]);
    await vi.waitFor(() =>
      expect(service.getFeedSnapshot("news")?.status).toBe("ready"),
    );
    expect(fetchPublicResource).toHaveBeenCalledTimes(2);
  });

  it("aborts an unresponsive source at the total deadline and on shutdown", async () => {
    const deadline = new AbortController();
    const timeout = vi
      .spyOn(AbortSignal, "timeout")
      .mockReturnValue(deadline.signal);

    vi.mocked(fetchPublicResource).mockImplementation(
      (_url, options) =>
        new Promise((_resolve, reject) => {
          options.signal.addEventListener(
            "abort",
            () => reject(options.signal.reason),
            { once: true },
          );
        }),
    );
    service.configureFeeds([source]);
    expect(timeout).toHaveBeenCalledWith(10000);
    deadline.abort(new Error("deadline exceeded"));
    await vi.waitFor(() =>
      expect(service.getFeedSnapshot("news")?.status).toBe("error"),
    );
    timeout.mockRestore();
    vi.advanceTimersByTime(300000);
    service.refreshDueFeeds();
    await service.close();
    expect(service.getFeedSnapshot("news")).toBeNull();
  });
});
