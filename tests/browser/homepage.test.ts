import { describe, expect, it } from "vitest";

import {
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

describe("Homepage in Firefox", () => {
  setupBrowserTests();

  it("switches tab routes and restores the selected tab after reload", async () => {
    await browser.$("=Work").click();
    await browser.waitUntil(
      async () => (await browser.getUrl()) === `${origin}/work`,
    );
    await browser.refresh();
    await browser.$('a[href="/work"][aria-current="page"]').waitForDisplayed();
    expect(await browser.getTitle()).toBe("Browser test");
  });

  it("keeps the connected tab aligned when switching routes on wide and narrow screens", async () => {
    const configuration = createWidgetConfiguration([
      createSearchWidgetFixture(),
    ]);

    configuration.tabs.push(
      { id: "projects", name: "Projects" },
      { id: "reading", name: "Reading archive" },
    );
    await loadBrowserConfiguration(configuration);

    const readingTab = browser.$("=Reading archive");
    const marker = browser.$(".tab-navigation__marker");

    await readingTab.moveTo();
    expect(
      await readingTab.execute((tab) => getComputedStyle(tab).backgroundColor),
    ).toBe("rgba(0, 0, 0, 0)");
    for (const width of headless ? [1440, 360] : [1440]) {
      await resizeBrowserViewport(width, 800);
      await readingTab.click();
      expect(await browser.getUrl()).toBe(`${origin}/reading-archive`);
      expect(await readingTab.getAttribute("aria-current")).toBe("page");
      await browser.waitUntil(async () => {
        const markerPosition = await marker.getLocation();
        const tabPosition = await readingTab.getLocation();

        return Math.abs(markerPosition.x - tabPosition.x) <= 1;
      });
      await browser.back();
      expect(await browser.$("=Home").getAttribute("aria-current")).toBe(
        "page",
      );
      await browser.$("aria/Web search query").waitForDisplayed();
    }
  });

  it("discards a page title change when editing is cancelled", async () => {
    await browser.$("aria/Edit homepage").click();
    await browser.$("button=Settings").click();
    await browser.$("#homepage-title").setValue("Discard this");
    await browser.$("button=Cancel").click();
    await browser.$("aria/Edit homepage").waitForDisplayed();
    await browser.refresh();
    await browser.$("aria/Edit homepage").waitForEnabled();
    expect(await browser.getTitle()).toBe("Browser test");
  });

  it("persists page and tab names and serves the renamed route directly", async () => {
    await browser.$("aria/Edit homepage").click();
    await browser.$("button=Settings").click();
    await browser.$("#homepage-title").setValue("My dashboard");
    await browser.$("#name-work").setValue("Projects");
    await saveAndReloadHomepage();
    expect(await browser.getTitle()).toBe("My dashboard");
    await browser.url(`${origin}/projects`);
    await browser
      .$('a[href="/projects"][aria-current="page"]')
      .waitForDisplayed();

    expect(await browser.$("aria/Tabs").getText()).toContain("Projects");
  });

  it("previews the actual dashboard across tabs and returns to the same section", async () => {
    const configuration = createWidgetConfiguration([
      createSearchWidgetFixture({
        placeholder: "Find something",
        transparency: 40,
      }),
    ]);

    await loadBrowserConfiguration(configuration);
    await browser.$("aria/Edit homepage").click();
    await browser.$("button=Settings").click();
    await browser.$("button=Appearance").click();
    await browser.$("#theme-background").setValue("#17213a");
    await browser.$("button=Preview").click();
    await browser.$("#homepage-settings").waitForDisplayed({ reverse: true });

    const backToSettings = browser.$("button=Back to settings");

    expect(await backToSettings.isFocused()).toBe(true);
    expect(await browser.$("aria/Edit Web search").isExisting()).toBe(false);
    expect(
      await browser.$('[gs-id="search-fixture"] .widget-host').isDisplayed(),
    ).toBe(true);
    await browser.$("=Work").click();
    expect(
      await browser.$('a[href="/work"][aria-current="page"]').isDisplayed(),
    ).toBe(true);
    expect((await readSavedBrowserConfiguration()).theme).toBeUndefined();

    await resizeBrowserViewport(headless ? 420 : 600, 900);
    await backToSettings.click();
    expect(
      await browser.$('select[aria-label="Settings section"]').getValue(),
    ).toBe("Appearance");
    expect(await browser.$("#theme-background").getValue()).toBe("#17213a");
    await browser.$("button=Preview").click();
    await saveAndReloadHomepage();
    expect((await readSavedBrowserConfiguration()).theme).toEqual({
      background: "#17213a",
    });
    expect(await browser.getUrl()).toBe(`${origin}/work`);
  });

  it("preserves an unsaved draft after a save failure and allows retry", async () => {
    await browser.$("aria/Edit homepage").click();
    await browser.$("button=Settings").click();
    await browser.$("#homepage-title").setValue("Retry save");

    const failedSave = await browser.mock(`${origin}/api/configuration`, {
      method: "put",
    });

    failedSave.respond(
      { error: "Unavailable" },
      { statusCode: 503, fetchResponse: false },
    );
    await browser.$("button=Save").click();
    await browser
      .$("p=Could not save. Your changes are still here. Try again.")
      .waitForDisplayed();
    expect(await browser.$("#homepage-title").getValue()).toBe("Retry save");
    expect((await readSavedBrowserConfiguration()).title).toBe("Browser test");
    await failedSave.restore();
    await saveAndReloadHomepage();
    expect(await browser.getTitle()).toBe("Retry save");
  });

  it("recovers from a configuration loading failure through Reload", async () => {
    const failedLoad = await browser.mock(`${origin}/api/configuration`, {
      method: "get",
    });

    failedLoad.respond(
      { error: "Unavailable" },
      { statusCode: 503, fetchResponse: false },
    );
    await browser.refresh();
    await browser
      .$("button=Configuration unavailable. Try again.")
      .waitForDisplayed();
    expect(await browser.$("aria/Edit homepage").isEnabled()).toBe(false);
    await browser.$("button=Configuration unavailable. Try again.").click();
    expect(await browser.$(".base-notification").isExisting()).toBe(false);
    await failedLoad.restore();
    await browser.$("button=Reload").click();
    await browser.$("aria/Edit homepage").waitForEnabled();
    expect(await browser.getTitle()).toBe("Browser test");
  });

  it("rejects a stale save from another browser tab without losing its draft", async () => {
    const originalTab = await browser.getWindowHandle();

    await browser.$("aria/Edit homepage").click();
    await browser.$("button=Settings").click();
    await browser.$("#homepage-title").setValue("First draft");

    const secondTab = await browser.newWindow(origin, { type: "tab" });

    if (!("contextId" in secondTab)) {
      throw new Error("This test requires a WebDriver BiDi browsing context.");
    }

    try {
      await secondTab.$("aria/Edit homepage").waitForEnabled();
      await secondTab.$("aria/Edit homepage").click();
      await secondTab.$("button=Settings").click();
      await secondTab.$("#homepage-title").setValue("Second saved");
      await secondTab.$("button=Save").click();
      await secondTab.$("aria/Edit homepage").waitForEnabled();
      await secondTab.refresh();
      await secondTab.$("aria/Edit homepage").waitForEnabled();
      await browser.switchToWindow(originalTab);
      await browser.$("button=Save").click();
      await browser
        .$(
          "p=Settings changed elsewhere. Cancel and reload before saving again.",
        )
        .waitForDisplayed();
      expect(await browser.$("#homepage-title").getValue()).toBe("First draft");
      expect((await readSavedBrowserConfiguration()).title).toBe(
        "Second saved",
      );
      await browser.$("button=Cancel").click();
      await browser.refresh();
      await browser.$("aria/Edit homepage").waitForEnabled();
      expect(await browser.getTitle()).toBe("Second saved");
    } finally {
      await secondTab.closeWindow();
      await browser.switchToWindow(originalTab);
    }
  });

  it("pauses the notification countdown on hover and resumes it when the pointer leaves", async () => {
    await browser.$("aria/Edit homepage").click();
    await browser.$("button=Save").click();

    const notification = browser.$("button=Saved.");

    await notification.waitForDisplayed();
    await notification.moveTo();
    await browser.pause(3100);
    expect(await notification.isDisplayed()).toBe(true);
    await browser.$("aria/Edit homepage").moveTo();
    await notification.waitForExist({ reverse: true });
  });
});
