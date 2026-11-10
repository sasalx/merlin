import type {
  Configuration,
  SearchWidget,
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
    layout: { x: 0, y: 0, w: 6, h: 2 },
    ...settings,
  };
}

export function createWidgetConfiguration(
  widgets: SearchWidget[],
): Configuration {
  return {
    version: 2,
    title: "Browser test",
    tabs: [
      { id: "home", name: "Home", widgets },
      { id: "work", name: "Work" },
    ],
  };
}
