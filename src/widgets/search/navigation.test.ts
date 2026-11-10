import { describe, expect, it } from "vitest";

import { buildSearchFormTarget, buildSearchUrl } from "./navigation";
import { defaultSearchEngines } from "~shared/search";

describe("Search navigation", () => {
  it("preserves encoded queries, repeated parameters and fragments for native form submission", () => {
    expect(
      buildSearchFormTarget(
        "https://example.com/find?q=caf%C3%A9%20%26%20ice&tag=one&tag=two#results",
      ),
    ).toEqual({
      action: "https://example.com/find#results",
      parameters: [
        ["q", "café & ice"],
        ["tag", "one"],
        ["tag", "two"],
      ],
    });

    expect(buildSearchFormTarget("https://example.com/find/caf%C3%A9")).toEqual(
      {
        action: "https://example.com/find/caf%C3%A9",
        parameters: [],
      },
    );
    expect(buildSearchFormTarget(undefined)).toBeUndefined();
    expect(buildSearchFormTarget("javascript:alert(1)")).toBeUndefined();
  });

  it.each(["duckduckgo", "google"] as const)(
    "encodes queries for %s without allowing query injection",
    (engine) => {
      const query = "雪 & q=other + # / ? = café";
      const destination = new URL(
        buildSearchUrl(`  ${query}  `, engine, defaultSearchEngines, [])!,
      );

      expect(destination.protocol).toBe("https:");
      expect(destination.searchParams.get("q")).toBe(query);
      expect(destination.searchParams.getAll("q")).toEqual([query]);
      if (engine === "google") {
        expect(destination.searchParams.get("hl")).toBe("en");
        expect(destination.searchParams.get("lr")).toBe("lang_en");
      } else {
        expect(destination.searchParams.get("kl")).toBe("uk-en");
      }
      expect(destination.hash).toBe("");
    },
  );

  it("rejects blank, oversized and unknown-engine queries", () => {
    expect(
      buildSearchUrl(" \n ", "google", defaultSearchEngines, []),
    ).toBeUndefined();

    expect(
      buildSearchUrl("a".repeat(121), "google", defaultSearchEngines, []),
    ).toBeUndefined();

    expect(
      buildSearchUrl(
        "hello",
        "constructor" as "google",
        defaultSearchEngines,
        [],
      ),
    ).toBeUndefined();

    expect(
      buildSearchUrl("a".repeat(120), "google", defaultSearchEngines, []),
    ).toBeDefined();
  });

  it("accepts encoded Unicode within the raw query length limit", () => {
    expect(
      buildSearchUrl("ࠀ".repeat(120), "google", defaultSearchEngines, []),
    ).toBeDefined();
  });

  it("keeps unknown bangs and the reserved history prefix as ordinary search text", () => {
    for (const query of [
      "!unknown query",
      "!! personal query",
      "site:example.com news",
    ]) {
      expect(
        new URL(
          buildSearchUrl(query, "google", defaultSearchEngines, [])!,
        ).searchParams.get("q"),
      ).toBe(query);
    }
  });

  it("resolves independent bang targets without adding them as search engines", () => {
    const engines = [
      {
        id: "web",
        name: "Web",
        urlTemplate: "https://example.com/search?q={query}",
      },
    ];
    const bangs = [
      {
        name: "Docs",
        bang: "!docs",
        urlTemplate: "https://docs.example.com/find/{query}?language=en",
      },
    ];

    expect(buildSearchUrl("  !DoCs \t 雪 & #/+  ", "web", engines, bangs)).toBe(
      "https://docs.example.com/find/%E9%9B%AA%20%26%20%23%2F%2B?language=en",
    );

    expect(
      new URL(
        buildSearchUrl("!unknown something", "web", engines, bangs)!,
      ).searchParams.get("q"),
    ).toBe("!unknown something");
    expect(buildSearchUrl("!docs   ", "web", engines, bangs)).toBeUndefined();
    expect(buildSearchUrl("query", "missing", engines, bangs)).toBeUndefined();
  });

  it("navigates explicit HTTP/HTTPS addresses without wrapping them in a search", () => {
    expect(
      buildSearchUrl(
        " https://example.com/path?q=snow#part ",
        "google",
        defaultSearchEngines,
        [],
      ),
    ).toBe("https://example.com/path?q=snow#part");

    expect(
      buildSearchUrl(
        "HTTP://localhost:3000/hello",
        "google",
        defaultSearchEngines,
        [],
      ),
    ).toBe("http://localhost:3000/hello");

    expect(
      new URL(
        buildSearchUrl("example.com", "google", defaultSearchEngines, [])!,
      ).searchParams.get("q"),
    ).toBe("example.com");

    expect(
      new URL(
        buildSearchUrl(
          "!g https://example.com",
          "google",
          defaultSearchEngines,
          [
            {
              name: "Google",
              bang: "!g",
              urlTemplate: "https://www.google.com/search?q={query}",
            },
          ],
        )!,
      ).searchParams.get("q"),
    ).toBe("https://example.com");
  });

  it.each([
    "javascript:alert(1)",
    "data:text/html,hello",
    "file:///etc/passwd",
    "ftp://example.com",
    "https://user:secret@example.com",
    "http://",
    "https://example.com/bad\npath",
    "https://example.com/\\evil",
    "\ud800",
  ])("rejects unsafe or malformed navigation: %j", (query) => {
    expect(
      buildSearchUrl(query, "google", defaultSearchEngines, []),
    ).toBeUndefined();
  });
});
