import { describe, expect, it } from "vitest";

import { buildSearchUrl } from "./navigation";

describe("Search navigation", () => {
  it.each(["duckduckgo", "google", "bing"] as const)(
    "encodes queries for %s without allowing query injection",
    (engine) => {
      const query = "雪 & q=other + # / ? = café";
      const destination = new URL(buildSearchUrl(`  ${query}  `, engine)!);

      expect(destination.protocol).toBe("https:");
      expect(destination.searchParams.get("q")).toBe(query);
      expect([...destination.searchParams]).toHaveLength(1);
      expect(destination.hash).toBe("");
    },
  );

  it("rejects blank, oversized and unknown-engine queries", () => {
    expect(buildSearchUrl(" \n ", "google")).toBeUndefined();
    expect(buildSearchUrl("a".repeat(2049), "google")).toBeUndefined();
    expect(buildSearchUrl("hello", "constructor" as "google")).toBeUndefined();
    expect(buildSearchUrl("a".repeat(2048), "bing")).toBeDefined();
  });

  it("treats URLs and bangs as plain queries until their implementation stage", () => {
    expect(
      new URL(
        buildSearchUrl("javascript:alert(1)", "google")!,
      ).searchParams.get("q"),
    ).toBe("javascript:alert(1)");

    expect(
      new URL(
        buildSearchUrl("!! personal query", "duckduckgo")!,
      ).searchParams.get("q"),
    ).toBe("!! personal query");
  });
});
