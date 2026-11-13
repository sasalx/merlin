import type { FeedSnapshot, FeedSource } from "../shared/feeds.ts";
import { parseFeed } from "./feedParser.ts";
import { fetchPublicResource } from "./publicHttp.ts";

interface FeedCacheEntry {
  url: string;
  refreshMilliseconds: number;
  nextRefresh: number;
  snapshot: FeedSnapshot;
  cancellation: AbortController | null;
}

export function createFeedService() {
  const entries = new Map<string, FeedCacheEntry>();
  const sourceUrls = new Map<string, string>();
  const pending = new Set<Promise<void>>();
  let closed = false;

  async function refreshFeed(entry: FeedCacheEntry) {
    const cancellation = new AbortController();

    entry.cancellation = cancellation;
    entry.nextRefresh = Date.now() + entry.refreshMilliseconds;
    try {
      const response = await fetchPublicResource(new URL(entry.url), {
        signal: AbortSignal.any([
          cancellation.signal,
          AbortSignal.timeout(10000),
        ]),
        maximumBytes: 1024 * 1024,
        maximumRedirects: 3,
        accept:
          "application/rss+xml, application/atom+xml, application/xml, text/xml",
      });
      const feed = parseFeed(response.body, response.url);

      if (!cancellation.signal.aborted && entries.get(entry.url) === entry) {
        entry.snapshot = {
          ...feed,
          status: "ready",
          updatedAt: new Date().toISOString(),
          error: null,
        };
      }
    } catch {
      if (!cancellation.signal.aborted && entries.get(entry.url) === entry) {
        entry.snapshot = {
          ...entry.snapshot,
          status: entry.snapshot.updatedAt ? "stale" : "error",
          error: "Feed could not be refreshed.",
        };
      }
    } finally {
      entry.cancellation = null;
    }
  }

  function refreshDueFeeds() {
    if (closed) {
      return;
    }
    for (const entry of entries.values()) {
      if (pending.size >= 3) {
        break;
      }
      if (entry.cancellation || entry.nextRefresh > Date.now()) {
        continue;
      }

      const operation = refreshFeed(entry);

      pending.add(operation);
      void operation.finally(() => {
        pending.delete(operation);
        refreshDueFeeds();
      });
    }
  }

  return {
    configureFeeds(sources: FeedSource[]) {
      if (closed) {
        return;
      }
      sourceUrls.clear();

      const intervals = new Map<string, number>();

      for (const source of sources) {
        const url = new URL(source.url).href;

        sourceUrls.set(source.id, url);
        intervals.set(
          url,
          Math.min(
            intervals.get(url) ?? Infinity,
            source.refreshMinutes * 60000,
          ),
        );
      }
      for (const [url, entry] of entries) {
        if (!intervals.has(url)) {
          entry.cancellation?.abort();
          entries.delete(url);
        }
      }
      for (const [url, refreshMilliseconds] of intervals) {
        const existing = entries.get(url);

        if (existing) {
          if (existing.refreshMilliseconds !== refreshMilliseconds) {
            existing.nextRefresh +=
              refreshMilliseconds - existing.refreshMilliseconds;
            existing.refreshMilliseconds = refreshMilliseconds;
          }
        } else {
          entries.set(url, {
            url,
            refreshMilliseconds,
            nextRefresh: 0,
            cancellation: null,
            snapshot: {
              status: "loading",
              title: "",
              items: [],
              updatedAt: null,
              error: null,
            },
          });
        }
      }
      refreshDueFeeds();
    },
    getFeedSnapshot(id: string): FeedSnapshot | null {
      const url = sourceUrls.get(id);
      const entry = url ? entries.get(url) : undefined;

      return entry ? structuredClone(entry.snapshot) : null;
    },
    refreshDueFeeds,
    async close() {
      closed = true;
      for (const entry of entries.values()) {
        entry.cancellation?.abort();
      }
      await Promise.allSettled(pending);
      entries.clear();
      sourceUrls.clear();
    },
  };
}
