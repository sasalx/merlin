import { describe, expect, it } from "vitest";

import { mergeRssArticles } from "./articles";
import type { FeedItem } from "~shared/feeds";

function article(id: string, publishedAt: string | null, path = id): FeedItem {
  return {
    id,
    title: id,
    url: `https://example.com/${path}`,
    publishedAt,
    excerpt: "",
  };
}

const sources = [
  {
    id: "first",
    label: "First",
    itemLimit: 3,
    items: [
      article("undated", null),
      article("first-tie", "2026-11-21"),
      article("older-duplicate", "2026-11-22", "duplicate"),
      article("first-newest", "2026-11-23"),
    ],
  },
  {
    id: "second",
    label: "Second",
    items: [
      article("second-tie", "2026-11-21"),
      article("invalid-date", "not a date"),
      article("newer-duplicate", "2026-11-24", "duplicate"),
    ],
  },
];

describe("RSS article display", () => {
  it("merges by date, keeps the newer duplicate and breaks ties by source order", () => {
    const items = mergeRssArticles(sources, 5);

    expect(items.map((item) => item.id)).toEqual([
      "newer-duplicate",
      "first-newest",
      "first-tie",
      "second-tie",
      "invalid-date",
    ]);
    expect(items[0]?.sourceLabel).toBe("Second");
  });

  it("applies feed limits before merging and caps each column independently", () => {
    const [first, second] = sources;

    expect(mergeRssArticles([first!], 10).map((item) => item.id)).toEqual([
      "first-newest",
      "older-duplicate",
      "first-tie",
    ]);

    expect(mergeRssArticles([second!], 1).map((item) => item.id)).toEqual([
      "newer-duplicate",
    ]);
  });
});
