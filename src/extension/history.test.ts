import { describe, expect, it } from "vitest";

import {
  historyChannel,
  isHistoryRequest,
  isHistoryResponse,
  parseHistoryUrl,
} from "../../shared/history.ts";
import { rankHistoryMatches } from "./history.ts";
import {
  homepagePermissionPattern,
  isHomepageFrame,
  readExtensionSettings,
} from "./settings.ts";

const request = {
  channel: historyChannel,
  type: "query",
  requestId: "request-123",
  query: "example",
  limit: 5,
};

describe("Firefox history boundary", () => {
  it.each([
    null,
    {},
    { ...request, channel: "other" },
    { ...request, query: "" },
    { ...request, query: "a".repeat(121) },
    { ...request, limit: 6 },
    { ...request, requestId: 12 },
  ])("rejects malformed requests: %j", (value) => {
    expect(isHistoryRequest(value)).toBe(false);
  });

  it("accepts bounded requests and safe results only", () => {
    expect(isHistoryRequest(request)).toBe(true);

    const response = {
      channel: historyChannel,
      type: "results",
      requestId: request.requestId,
      available: true,
      matches: [{ title: "Example", url: "https://example.com/" }],
    };

    expect(isHistoryResponse(response)).toBe(true);
    expect(
      isHistoryResponse({
        ...response,
        matches: Array(6).fill(response.matches[0]),
      }),
    ).toBe(false);

    expect(
      isHistoryResponse({
        ...response,
        matches: [{ title: "Bad", url: "javascript:alert(1)" }],
      }),
    ).toBe(false);

    expect(
      isHistoryResponse({
        ...response,
        matches: [{ title: "a".repeat(121), url: "https://example.com/" }],
      }),
    ).toBe(false);
  });

  it.each([
    "javascript:alert(1)",
    "file:///secret",
    "https://user:secret@example.com/",
    `https://example.com/${"a".repeat(120)}`,
  ])("rejects unsafe or oversized URLs: %s", (url) => {
    expect(parseHistoryUrl(url)).toBeUndefined();
  });

  it("reads explicit current settings and requests host access without hardcoded origins", () => {
    expect(
      readExtensionSettings({
        homepageUrl: "http://localhost:5173/work",
        useAsNewTab: true,
      }),
    ).toEqual({ homepageUrl: "http://localhost:5173/work", useAsNewTab: true });

    expect(
      readExtensionSettings({ homepageUrl: "https://example.com/" }),
    ).toBeUndefined();

    expect(homepagePermissionPattern("http://localhost:5173/work")).toBe(
      "http://localhost/*",
    );
  });

  it("checks the exact origin and top-level tab even though host permission patterns ignore ports", () => {
    expect(
      isHomepageFrame(
        "http://localhost:5173/",
        "http://localhost:5173/work",
        0,
        1,
      ),
    ).toBe(true);

    expect(
      isHomepageFrame("http://localhost:5173/", "http://localhost:3000/", 0, 1),
    ).toBe(false);

    expect(
      isHomepageFrame(
        "http://localhost:5173/",
        "https://localhost:5173/",
        0,
        1,
      ),
    ).toBe(false);

    expect(
      isHomepageFrame("http://localhost:5173/", "http://localhost:5173/", 1, 1),
    ).toBe(false);

    expect(
      isHomepageFrame(
        "http://localhost:5173/",
        "http://localhost:5173/",
        0,
        undefined,
      ),
    ).toBe(false);
  });

  it("ranks matching titles/URLs, deduplicates and limits results without learned selections", () => {
    const candidates = Array.from({ length: 8 }, (_, index) => ({
      title: `Example ${index}`,
      url: `https://example.com/${index}`,
      visitCount: index + 1,
      lastVisitTime: 1000,
    }));

    candidates.push(candidates[0]!);
    expect(rankHistoryMatches("example", candidates, 5, 1000)).toHaveLength(5);
    expect(rankHistoryMatches("example", candidates, 1, 1000)).toEqual([
      { title: "Example 7", url: "https://example.com/7" },
    ]);
    expect(rankHistoryMatches("no matches", candidates, 5, 1000)).toEqual([]);
    expect(
      rankHistoryMatches(
        "example",
        [{ title: "example", url: "javascript:alert(1)" }],
        5,
      ),
    ).toEqual([]);
  });
});
