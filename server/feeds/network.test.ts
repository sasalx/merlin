import { describe, expect, it } from "vitest";

import { parseFeed } from "./parser.ts";
import { fetchPublicResource } from "#server/http/publicHttp";

describe("Public feed network integration", () => {
  it.skipIf(process.env.MERLIN_PUBLIC_FEED_SMOKE !== "1")(
    "fetches and normalizes the BBC news RSS feed using the production connection policy",
    async () => {
      const response = await fetchPublicResource(
        new URL("https://feeds.bbci.co.uk/news/rss.xml"),
        {
          signal: AbortSignal.timeout(10000),
          maximumBytes: 1024 * 1024,
          maximumRedirects: 3,
          accept: "application/rss+xml, application/xml, text/xml",
        },
      );
      const feed = parseFeed(response.body, response.url);

      expect(feed.title).toContain("BBC");
      expect(feed.items.length).toBeGreaterThan(0);
      expect(feed.items.length).toBeLessThanOrEqual(100);
      expect(feed.items.every((item) => item.url.startsWith("https://"))).toBe(
        true,
      );
    },
    15000,
  );
});
