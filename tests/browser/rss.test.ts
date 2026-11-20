import { afterEach, describe, expect, it, vi } from "vitest";

import * as feedTransport from "../../server/publicHttp.ts";
import type { FeedSnapshot } from "../../shared/feeds.ts";
import {
  createRssWidgetFixture,
  createSearchWidgetFixture,
  createWidgetConfiguration,
} from "./fixtures.ts";
import {
  browser,
  headless,
  loadBrowserConfiguration,
  origin,
  readSavedBrowserConfiguration,
  resizeBrowserViewport,
  saveAndReloadHomepage,
  setupBrowserTests,
} from "./setup.ts";

const publishedAt = new Date(
  Math.floor(Date.now() / 1000) * 1000 - (6 * 60 + 5) * 60000,
);
const feedResponse = {
  url: new URL("https://news.example/feed"),
  body: Buffer.from(`<rss><channel><title>Example News</title>
    ${Array.from({ length: 20 }, (_, index) => `<item><title>Article ${index + 1}</title><link>${origin}/work?article=${index + 1}</link><pubDate>${publishedAt.toUTCString()}</pubDate>${index === 0 ? `<points>370</points><commentCount>202</commentCount><comments>${origin}/work?discussion=1</comments>` : ""}<description><![CDATA[<p>Summary ${index + 1}</p><script>bad()</script>]]></description></item>`).join("")}
    </channel></rss>`),
};
const cached: FeedSnapshot = {
  status: "ready",
  title: "Cached source",
  updatedAt: "2026-11-13T12:00:00Z",
  error: null,
  items: [
    {
      id: "cached",
      title: "Cached article",
      url: `${origin}/work?article=cached`,
      publishedAt: null,
      excerpt: "Cached excerpt",
    },
  ],
};

describe("RSS widget in Firefox", () => {
  setupBrowserTests();

  afterEach(() => vi.restoreAllMocks());

  function mockFeedTransport() {
    return vi
      .spyOn(feedTransport, "fetchPublicResource")
      .mockResolvedValue(feedResponse);
  }

  async function mockSnapshot(snapshot: FeedSnapshot, statusCode = 200) {
    const request = await browser.mock(`${origin}/api/feeds/rss-fixture`, {
      method: "get",
    });

    request.respond(snapshot, {
      statusCode,
      fetchResponse: false,
      headers: { "content-type": "application/json" },
    });
    return request;
  }

  it("defers client requests offscreen and on inactive tabs while server feeds refresh independently", async () => {
    const provider = mockFeedTransport();
    const requests = await mockSnapshot(cached);
    const configuration = createWidgetConfiguration([
      createRssWidgetFixture({ layout: { x: 0, y: 30, w: 6, h: 6 } }),
    ]);

    await loadBrowserConfiguration(configuration);
    expect(requests.calls).toHaveLength(0);
    expect(provider).toHaveBeenCalledOnce();
    await browser.$('[gs-id="rss-fixture"]').scrollIntoView();
    await browser.$("a=Cached article").waitForDisplayed();
    expect(requests.calls.length).toBeGreaterThan(0);
    configuration.tabs[1]!.widgets = [
      createRssWidgetFixture({ id: "rss-inactive" }),
    ];

    const inactiveRequests = await browser.mock(
      `${origin}/api/feeds/rss-inactive`,
      { method: "get" },
    );

    inactiveRequests.respond(cached, {
      statusCode: 200,
      fetchResponse: false,
      headers: { "content-type": "application/json" },
    });
    await loadBrowserConfiguration(configuration);
    expect(inactiveRequests.calls).toHaveLength(0);
    await browser.$("=Work").click();
    await browser.$("a=Cached article").waitForDisplayed();
    expect(inactiveRequests.calls.length).toBeGreaterThan(0);
  });

  it("adds an RSS widget through a local preview and persists its settings", async () => {
    const provider = mockFeedTransport();

    await browser.$("aria/Edit homepage").click();
    await browser.$("button=+ Add widget").click();
    await browser.$("aria/Available widgets").$("button*=RSS").click();
    await browser.$("a=The latest from your feed").waitForDisplayed();
    await browser.$('input[id^="rss-title-"]').setValue("Reading");
    await browser
      .$('input[id^="rss-url-"]')
      .setValue("https://news.example/feed");
    await browser.$('input[id^="rss-limit-"]').setValue("3");
    await browser.$("label*=Show excerpts").click();
    expect(provider).not.toHaveBeenCalled();
    await browser.$("dialog").$("button=Add widget").click();
    await browser.$("dialog").waitForExist({ reverse: true });
    expect(provider).not.toHaveBeenCalled();
    await saveAndReloadHomepage();
    await browser.$("a=Article 1").waitForDisplayed();
    expect(await browser.$$(".rss-widget article")).toHaveLength(3);
    expect(await browser.$(".rss-widget__source").getText()).toBe(
      "Example News",
    );
    expect(await browser.$("p=Summary 1").getText()).toBe("Summary 1");
    expect(
      await browser
        .$(".rss-widget li:first-child time")
        .getAttribute("datetime"),
    ).toBe(publishedAt.toISOString());

    const metadata = browser.$(
      ".rss-widget li:first-child .rss-widget__metadata",
    );

    expect(await metadata.$("time").getText()).toBe("6h");
    expect(await metadata.getText()).toContain("370 points");
    expect(await metadata.$("a=202 comments").getAttribute("href")).toBe(
      `${origin}/work?discussion=1`,
    );

    expect(await metadata.$("a=127.0.0.1").getAttribute("href")).toBe(
      `${origin}/work?article=1`,
    );

    expect(
      (await readSavedBrowserConfiguration()).tabs[0]?.widgets?.[0],
    ).toMatchObject({
      type: "rss",
      title: "Reading",
      source: { url: "https://news.example/feed" },
      itemLimit: 3,
      showExcerpt: true,
    });
    await browser.$("a=Article 1").click();
    await browser.waitUntil(
      async () =>
        new URL(await browser.getUrl()).searchParams.get("article") === "1",
    );
  });

  it("supports modal/main Cancel, applies display changes only on confirmation and removes saved widgets", async () => {
    mockFeedTransport();
    await loadBrowserConfiguration(
      createWidgetConfiguration([createRssWidgetFixture()]),
    );
    await browser.$("a=Article 1").waitForDisplayed();
    await browser.$("aria/Edit homepage").click();
    await browser.$("aria/Edit News").click();
    await browser.$("label*=Show excerpts").click();
    await browser
      .$(".widget-dialog__preview li:first-child .rss-widget__excerpt")
      .waitForDisplayed();
    await browser.$("dialog").$("button=Cancel").click();
    expect(
      await browser.$(".workspace .rss-widget__excerpt").isExisting(),
    ).toBe(false);
    await browser.$("aria/Edit News").click();
    await browser.$('input[id^="rss-title-"]').setValue("Discarded");
    await browser.$("dialog").$("button=Apply changes").click();
    await browser.$("button=Cancel").click();
    await browser.$("h2=News").waitForDisplayed();
    await browser.$("aria/Edit homepage").click();
    await browser.$("aria/Edit News").click();
    await browser.$('input[id^="rss-limit-"]').setValue("2");
    await browser.$("label*=Show timestamps").click();
    await browser.$("label*=Show source").click();
    await browser.$("dialog").$("button=Apply changes").click();
    await saveAndReloadHomepage();
    await browser.$("a=Article 1").waitForDisplayed();
    expect(await browser.$$(".rss-widget article")).toHaveLength(2);
    expect(await browser.$(".rss-widget time").isExisting()).toBe(false);
    expect(await browser.$(".rss-widget__source").isExisting()).toBe(false);
    await browser.$("aria/Edit homepage").click();
    await browser.$("aria/Remove News").click();
    await saveAndReloadHomepage();
    expect(await browser.$(".rss-widget").isExisting()).toBe(false);
  });

  it("keeps search usable while a feed is slow and displays results when ready", async () => {
    let finishFeed!: (response: typeof feedResponse) => void;
    const provider = vi
      .spyOn(feedTransport, "fetchPublicResource")
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishFeed = resolve;
          }),
      );

    try {
      await loadBrowserConfiguration(
        createWidgetConfiguration([
          createRssWidgetFixture(),
          createSearchWidgetFixture({ layout: { x: 6, y: 0, w: 6, h: 2 } }),
        ]),
      );
      await browser.$("p=Loading articles…").waitForDisplayed();
      await browser.$("aria/Web search query").setValue("still usable");
      expect(await browser.$("aria/Web search query").getValue()).toBe(
        "still usable",
      );
      finishFeed(feedResponse);
      await browser.$("a=Article 1").waitForDisplayed();
      expect(provider).toHaveBeenCalledOnce();
    } finally {
      finishFeed?.(feedResponse);
    }
  });

  it("shows cached stale results, empty feeds and error recovery", async () => {
    mockFeedTransport();
    await mockSnapshot({ ...cached, status: "stale", error: "Refresh failed" });
    await loadBrowserConfiguration(
      createWidgetConfiguration([createRssWidgetFixture()]),
    );
    await browser.$("a=Cached article").waitForDisplayed();
    await browser.$("p*=Could not refresh").waitForDisplayed();
    await browser.mockRestoreAll();
    await mockSnapshot({ ...cached, items: [] });
    await browser.refresh();
    await browser.$("p=No articles yet.").waitForDisplayed();
    await browser.mockRestoreAll();
    await mockSnapshot({
      ...cached,
      status: "error",
      items: [],
      updatedAt: null,
      error: "Unavailable",
    });
    await browser.refresh();
    await browser.$("p=Feed is unavailable.").waitForDisplayed();
    await browser.mockRestoreAll();

    const failed = await mockSnapshot(cached, 503);

    await browser.refresh();
    await browser.$("p=Feed is unavailable.").waitForDisplayed();
    await failed.restore();
    await mockSnapshot(cached);
    await browser.$("button=Retry").click();
    await browser.$("a=Cached article").waitForDisplayed();
  });

  it("renders hostile feed content as text, rejects unsafe links and blocks invalid settings", async () => {
    mockFeedTransport();
    await mockSnapshot({
      ...cached,
      items: [
        {
          ...cached.items[0]!,
          title: '<img src=x onerror="bad()">',
          excerpt: "<script>bad()</script>",
        },
      ],
    });

    await loadBrowserConfiguration(
      createWidgetConfiguration([
        createRssWidgetFixture({ showExcerpt: true }),
      ]),
    );
    await browser.$(".rss-widget__title").waitForDisplayed();
    expect(await browser.$(".rss-widget__title").getText()).toBe(
      '<img src=x onerror="bad()">',
    );
    expect(await browser.$(".rss-widget img").isExisting()).toBe(false);
    expect(await browser.$(".rss-widget script").isExisting()).toBe(false);
    await browser.mockRestoreAll();
    await mockSnapshot({
      ...cached,
      items: [{ ...cached.items[0]!, url: "javascript:alert(1)" }],
    });
    await browser.refresh();
    await browser.$("p=Feed is unavailable.").waitForDisplayed();
    expect(await browser.$(".rss-widget__title").isExisting()).toBe(false);
    await browser.$("aria/Edit homepage").click();
    await browser.$("aria/Edit News").click();
    await browser.$('input[id^="rss-url-"]').setValue("file:///tmp/feed");
    await browser.$("dialog").$("button=Apply changes").click();
    await browser.$("p*=Check the title, feed URL").waitForDisplayed();
    await browser
      .$('input[id^="rss-url-"]')
      .setValue("https://news.example/feed");
    await browser.$('input[id^="rss-limit-"]').setValue("0");
    await browser.$("dialog").$("button=Apply changes").click();
    await browser.$("p*=Check the title, feed URL").waitForDisplayed();
  });

  it("scrolls articles inside the card and preserves geometry after resize and narrow layout", async () => {
    mockFeedTransport();
    await loadBrowserConfiguration(
      createWidgetConfiguration([
        createRssWidgetFixture({ itemLimit: 20, showExcerpt: true }),
      ]),
    );
    await browser.$("a=Article 1").waitForDisplayed();

    const card = browser.$('[gs-id="rss-fixture"]');

    expect(
      await card
        .$(".widget-host__body")
        .execute((body) => body.scrollHeight > body.clientHeight),
    ).toBe(true);
    await browser.$("aria/Edit homepage").click();

    const handle = card.$(".ui-resizable-se");

    await handle.waitForDisplayed();
    await browser
      .action("pointer")
      .move({ origin: handle })
      .down()
      .move({ x: 80, y: 80, origin: "pointer", duration: 300 })
      .up()
      .perform();
    await saveAndReloadHomepage();

    const savedLayout = (await readSavedBrowserConfiguration()).tabs[0]!
      .widgets![0]!.layout;

    expect(savedLayout.h).toBeGreaterThan(6);
    await resizeBrowserViewport(headless ? 420 : 600, 900);
    expect(
      await browser
        .$(".rss-widget")
        .execute((widget) => widget.scrollWidth <= widget.clientWidth),
    ).toBe(true);
    await resizeBrowserViewport(1440, 900);
    expect(
      (await readSavedBrowserConfiguration()).tabs[0]!.widgets![0]!.layout,
    ).toEqual(savedLayout);
  });
});
