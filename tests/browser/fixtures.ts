import type {
  Configuration,
  RssWidget,
  SearchWidget,
  Widget,
} from "../../shared/configuration.ts";
import { origin } from "./setup.ts";

export function createSearchWidgetFixture(
  settings: Partial<SearchWidget> = {},
): SearchWidget {
  return {
    id: "search-fixture",
    type: "search",
    title: "Web search",
    placeholder: "Search the web",
    engine: "primary",
    engines: [
      {
        id: "primary",
        name: "Primary",
        urlTemplate: `${origin}/work?engine=primary&q={query}`,
      },
      {
        id: "secondary",
        name: "Secondary",
        urlTemplate: `${origin}/work?engine=secondary&q={query}`,
      },
    ],
    bangs: [
      {
        name: "Videos",
        bang: "!video",
        urlTemplate: `${origin}/work?bang=video&q={query}`,
      },
    ],
    showTitle: true,
    showButton: true,
    autofocus: false,
    focusShortcut: false,
    layout: { x: 0, y: 0, w: 6, h: 4 },
    ...settings,
  };
}

export function createWidgetConfiguration(widgets: Widget[]): Configuration {
  return {
    version: 2,
    title: "Browser test",
    tabs: [
      { id: "home", name: "Home", widgets },
      { id: "work", name: "Work" },
    ],
  };
}

export function createRssWidgetFixture(
  settings: Partial<RssWidget> = {},
): RssWidget {
  const id = settings.id ?? "rss-fixture";

  return {
    id,
    type: "rss",
    title: "News",
    showTitle: true,
    sources: [{ id, url: "https://news.example/feed", refreshMinutes: 15 }],
    columns: [{ sourceIds: [id], itemLimit: 10 }],
    showSource: true,
    showTimestamp: true,
    showExcerpt: false,
    layout: { x: 0, y: 0, w: 6, h: 18 },
    ...settings,
  };
}
