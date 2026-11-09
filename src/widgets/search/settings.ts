import type { SearchWidget } from "~shared/configuration";
import { defaultSearchBangs, defaultSearchEngines } from "~shared/search";

export function createSearchWidget(): SearchWidget {
  return {
    id: "preview-search",
    type: "search",
    title: "Search",
    engine: "google",
    engines: defaultSearchEngines.map((engine) => ({ ...engine })),
    bangs: defaultSearchBangs.map((mapping) => ({ ...mapping })),
    placeholder: "Search the web",
    showTitle: true,
    showButton: true,
    autofocus: false,
    focusShortcut: false,
    layout: { x: 0, y: 0, w: 6, h: 2 },
  };
}
