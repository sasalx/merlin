import { describe, expect, it } from "vitest";

import {
  browser,
  origin,
  readSavedBrowserConfiguration,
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

  it("discards a page title change when editing is cancelled", async () => {
    await browser.$("aria/Edit homepage").click();
    await browser.$("#homepage-title").setValue("Discard this");
    await browser.$("button=Cancel").click();
    await browser.$("aria/Edit homepage").waitForDisplayed();
    await browser.refresh();
    await browser.$("aria/Edit homepage").waitForEnabled();
    expect(await browser.getTitle()).toBe("Browser test");
  });

  it("persists page and tab names and serves the renamed route directly", async () => {
    await browser.$("aria/Edit homepage").click();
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

  it("preserves an unsaved draft after a save failure and allows retry", async () => {
    await browser.$("aria/Edit homepage").click();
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
      .$("p=Configuration unavailable. Try again.")
      .waitForDisplayed();
    expect(await browser.$("aria/Edit homepage").isEnabled()).toBe(false);
    await failedLoad.restore();
    await browser.$("button=Reload").click();
    await browser.$("aria/Edit homepage").waitForEnabled();
    expect(await browser.getTitle()).toBe("Browser test");
  });

  it("rejects a stale save from another browser tab without losing its draft", async () => {
    const originalTab = await browser.getWindowHandle();

    await browser.$("aria/Edit homepage").click();
    await browser.$("#homepage-title").setValue("First draft");

    const secondTab = await browser.newWindow(origin, { type: "tab" });

    if (!("contextId" in secondTab)) {
      throw new Error("This test requires a WebDriver BiDi browsing context.");
    }

    try {
      await secondTab.$("aria/Edit homepage").waitForEnabled();
      await secondTab.$("aria/Edit homepage").click();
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
});
