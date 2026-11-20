import type { RssWidget } from "~shared/configuration";

export function createRssWidget(): RssWidget {
  return {
    id: "preview-rss",
    type: "rss",
    title: "News",
    showTitle: true,
    source: { url: "", refreshMinutes: 15 },
    showSource: true,
    showTimestamp: true,
    showExcerpt: false,
    itemLimit: 10,
    layout: { x: 0, y: 0, w: 6, h: 6 },
  };
}
