import type { RssSource, RssWidget } from "~shared/configuration";

export function createRssSource(): RssSource {
  const identifier = Array.from(
    crypto.getRandomValues(new Uint8Array(16)),
    (byte) => byte.toString(16).padStart(2, "0"),
  ).join("");

  return { id: `feed-${identifier}`, url: "", refreshMinutes: 15 };
}

export function createRssWidget(): RssWidget {
  const source = createRssSource();

  return {
    id: "preview-rss",
    type: "rss",
    title: "News",
    showTitle: true,
    sources: [source],
    columns: [{ sourceIds: [source.id], itemLimit: 10 }],
    showSource: true,
    showTimestamp: true,
    showExcerpt: false,
    layout: { x: 0, y: 0, w: 6, h: 18 },
  };
}
