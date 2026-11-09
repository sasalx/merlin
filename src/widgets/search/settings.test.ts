import { describe, expect, it } from "vitest";

import {
  isSearchWidget,
  isValidConfiguration,
  type SearchWidget,
} from "~shared/configuration";
import {
  defaultSearchEngines,
  isSearchBangConfiguration,
  isSearchEngineConfiguration,
  isSearchUrlTemplate,
  type SearchBang,
  type SearchEngine,
} from "~shared/search";

const widget: SearchWidget = {
  engines: defaultSearchEngines.map((engine) => ({ ...engine })),
  bangs: [],

  id: "search-test",
  type: "search",
  title: "Search",
  engine: "duckduckgo",
  placeholder: "Find",
  layout: { x: 0, y: 0, w: 6, h: 2 },
};

describe("Search engine configuration", () => {
  it("requires explicit engine and bang lists", () => {
    expect(isSearchWidget(widget)).toBe(true);
    expect(isSearchWidget({ ...widget, engines: undefined })).toBe(false);
    expect(isSearchWidget({ ...widget, bangs: undefined })).toBe(false);
    expect(isSearchEngineConfiguration("google", defaultSearchEngines)).toBe(
      true,
    );
  });

  it.each([
    "javascript:alert('{query}')",
    "data:text/html,{query}",
    "ftp://example.com/{query}",
    "https://{query}.example.com/",
    "https://example.com/#{query}",
    "https://user:password@example.com/?q={query}",
    "https://example.com/search",
    "https://example.com/{query}?q={query}",
    "https://example.com/{query}/{other}",
    "https://example.com/\\path?q={query}",
    "https://example.com/search?q={query}\n",
    "https://example.com/" + "a".repeat(2048) + "?q={query}",
  ])("rejects invalid templates: %j", (template) => {
    expect(isSearchUrlTemplate(template)).toBe(false);
  });

  it("accepts HTTP/HTTPS path or query placeholders", () => {
    expect(isSearchUrlTemplate("http://localhost:8080/find/{query}")).toBe(
      true,
    );

    expect(
      isSearchUrlTemplate("https://example.com/search?source=home&q={query}"),
    ).toBe(true);
  });

  it("rejects missing defaults and duplicate engine IDs/names", () => {
    const engines = defaultSearchEngines.map((engine) => ({ ...engine }));
    const invalidLists: SearchEngine[][] = [
      [],
      [engines[0]!, engines[0]!],
      [engines[0]!, { ...engines[1]!, name: "duckduckgo" }],
      [{ ...engines[0]!, urlTemplate: "javascript:{query}" }],
      Array.from({ length: 17 }, (_, index) => ({
        id: `engine-${index}`,
        name: `Engine ${index}`,
        urlTemplate: "https://example.com/?q={query}",
      })),
    ];

    expect(isSearchEngineConfiguration("missing", engines)).toBe(false);
    expect(
      isSearchWidget({ ...widget, engines: [{ ...engines[0]!, bang: "!yt" }] }),
    ).toBe(false);
    for (const invalid of invalidLists) {
      expect(isSearchEngineConfiguration("duckduckgo", invalid)).toBe(false);
      expect(isSearchWidget({ ...widget, engines: invalid })).toBe(false);
      expect(
        isValidConfiguration({
          version: 2,
          title: "Merlin",
          tabs: [
            {
              id: "home",
              name: "Home",
              widgets: [{ ...widget, engines: invalid }],
            },
          ],
        }),
      ).toBe(false);
    }
    expect(isSearchEngineConfiguration("duckduckgo", [engines[0]!])).toBe(true);
  });

  it("validates independent bangs and rejects duplicate/reserved/unsafe mappings", () => {
    const mapping: SearchBang = {
      name: "YouTube",
      bang: "!yt",
      urlTemplate: "https://www.youtube.com/results?search_query={query}",
    };

    expect(isSearchBangConfiguration([mapping])).toBe(true);
    expect(isSearchWidget({ ...widget, bangs: [mapping] })).toBe(true);
    expect(isSearchBangConfiguration([])).toBe(true);
    for (const invalid of [
      [mapping, { ...mapping, bang: "!YT" }],
      [{ ...mapping, bang: "!!" }],
      [{ ...mapping, bang: "!with spaces" }],
      [{ ...mapping, urlTemplate: "javascript:{query}" }],
    ]) {
      expect(isSearchBangConfiguration(invalid)).toBe(false);
      expect(isSearchWidget({ ...widget, bangs: invalid })).toBe(false);
      expect(
        isValidConfiguration({
          version: 2,
          title: "Merlin",
          tabs: [
            {
              id: "home",
              name: "Home",
              widgets: [{ ...widget, bangs: invalid }],
            },
          ],
        }),
      ).toBe(false);
    }
  });
});
