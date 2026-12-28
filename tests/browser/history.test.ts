import { resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

import {
  createSearchWidgetFixture,
  createWidgetConfiguration,
} from "./fixtures.ts";
import {
  browser,
  loadBrowserConfiguration,
  origin,
  setupBrowserTests,
} from "./setup.ts";

// Only this disposable test profile auto-grants the optional host prompt.
describe("Firefox history extension", () => {
  setupBrowserTests({
    firefoxPreferences: { "extensions.webextOptionalPermissionPrompts": false },
    systemAccess: true,
  });

  let settingsPage: WebdriverIO.BrowsingContext;

  beforeAll(async () => {
    await browser.url(origin);

    const homepageTab = await browser.getWindowHandle();

    const installation = {
      extensionData: { type: "path" as const, path: resolve("dist/extension") },
      "moz:allowPrivateBrowsing": true,
    };

    await browser.webExtensionInstall(installation);
    await findSettingsPage();
    await browser.switchToWindow(homepageTab);
    await browser.url(origin);
  });

  async function findSettingsPage(): Promise<void> {
    await browser.waitUntil(async () => {
      for (const page of await browser.browsingContexts()) {
        if (
          (await page.getUrl()).startsWith("moz-extension:") &&
          (await page.getUrl()).endsWith("/options.html")
        ) {
          settingsPage = page;
          return true;
        }
      }
      return false;
    });
  }

  async function configureHomepage(): Promise<void> {
    await settingsPage.refresh();
    await settingsPage.$("#homepage-url").waitForEnabled();
    await settingsPage.$("#homepage-url").setValue(origin);

    const newTabToggle = settingsPage.$('input[type="checkbox"]');

    if (await newTabToggle.isSelected()) {
      await newTabToggle.click();
    }
    await settingsPage.$("button=Save").click();
    await settingsPage
      .$("p=Saved. Reload your homepage to enable history suggestions.")
      .waitForDisplayed();
  }

  async function seedHistory(): Promise<void> {
    await settingsPage.execute(async (homepageOrigin) => {
      for (let index = 0; index < 6; index++) {
        await globalThis.browser.history.addUrl({
          url: `${homepageOrigin}/work?merlinseed=${index}`,
          title: `Merlinseed ${index}`,
          visitTime: Date.now() - index * 1000,
        });
      }
      await globalThis.browser.history.addUrl({
        url: `${homepageOrigin}/work?single-merlin=yes`,
        title: "Single-merlin",
        visitTime: Date.now(),
      });
    }, origin);
  }

  async function loadHistoryWidget(): Promise<void> {
    const widget = createSearchWidgetFixture();

    widget.engines[0]!.suggestionUrlTemplate =
      "https://example.com/suggest?q={query}";
    await loadBrowserConfiguration(createWidgetConfiguration([widget]));
    await browser.$("aria/Web search query").waitForDisplayed();
  }

  it("opens the settings page on the first click from Firefox's extensions menu", async () => {
    const homepageTab = await browser.getWindowHandle();

    for (let clickIndex = 0; clickIndex < 2; clickIndex++) {
      await settingsPage.closeWindow();
      await browser.switchToWindow(homepageTab);
      await browser.setMozContext("chrome");
      try {
        const launcher = await browser.findElement(
          "css selector",
          "#unified-extensions-button",
        );

        await browser.elementClick(
          launcher["element-6066-11e4-a52e-4f735466cecf"],
        );

        const selector =
          '[data-extensionid="merlin-helper@sasalx.github.io"].unified-extensions-item-action-button';

        await browser.waitUntil(
          async () =>
            (await browser.findElements("css selector", selector)).length === 1,
        );

        const action = await browser.findElement("css selector", selector);

        await browser.elementClick(
          action["element-6066-11e4-a52e-4f735466cecf"],
        );
      } finally {
        await browser.setMozContext("content");
      }
      await findSettingsPage();
      await settingsPage.$("#homepage-url").waitForEnabled();
      await browser.switchToWindow(homepageTab);
    }
  });

  it("saves a configurable homepage and keeps history first while autocomplete works alongside it", async () => {
    await configureHomepage();
    await seedHistory();

    const autocomplete = await browser.mock(`${origin}/api/autocomplete`, {
      method: "post",
    });

    autocomplete.respond(
      { suggestions: ["provider first", "provider second"] },
      { statusCode: 200, fetchResponse: false },
    );
    await loadHistoryWidget();
    await browser.$("aria/Web search query").setValue("merlinseed");
    await browser.waitUntil(
      async () => (await browser.$$('a[role="option"]')).length === 3,
    );

    const options = await browser.$$('a[role="option"]');

    expect(await options[0]!.getAttribute("href")).toContain("merlinseed=");
    expect(await options[0]!.getAttribute("aria-selected")).toBe("true");
    expect(await options[1]!.getText()).toBe("provider first");
    expect(await options[2]!.getText()).toBe("provider second");
    expect(autocomplete.calls.length).toBeGreaterThan(0);
  });

  it("returns at most five history-only results and never asks autocomplete for !! queries", async () => {
    await configureHomepage();
    await seedHistory();

    const autocomplete = await browser.mock(`${origin}/api/autocomplete`, {
      method: "post",
    });

    autocomplete.respond(
      { suggestions: ["must not appear"] },
      { statusCode: 200, fetchResponse: false },
    );
    await loadHistoryWidget();
    await browser.$("aria/Web search query").setValue("!! merlinseed");
    await browser.waitUntil(
      async () => (await browser.$$('a[role="option"]')).length === 5,
    );
    expect(autocomplete.calls).toHaveLength(0);
    expect(
      await browser
        .$('a[role="option"][aria-selected="true"]')
        .getAttribute("href"),
    ).toContain("merlinseed=");
    await browser.keys("ArrowDown");

    const selectedUrl = await browser
      .$('a[role="option"][aria-selected="true"]')
      .getAttribute("href");

    await browser.keys("Enter");
    await browser.waitUntil(
      async () => (await browser.getUrl()) === selectedUrl,
    );
  });

  it("opens the first history match with Enter and handles fewer than five results", async () => {
    await configureHomepage();
    await seedHistory();
    await loadHistoryWidget();
    await browser.$("aria/Web search query").setValue("!! single-merlin");
    await browser.waitUntil(
      async () => (await browser.$$('a[role="option"]')).length === 1,
    );
    await browser.keys("Enter");
    await browser.waitUntil(
      async () =>
        new URL(await browser.getUrl()).searchParams.get("single-merlin") ===
        "yes",
    );
  });

  it("follows a clicked history match without searching its title", async () => {
    await configureHomepage();
    await seedHistory();
    await loadHistoryWidget();
    await browser.$("aria/Web search query").setValue("!! single-merlin");
    await browser.$('a[role="option"]').click();
    await browser.waitUntil(
      async () =>
        new URL(await browser.getUrl()).searchParams.get("single-merlin") ===
        "yes",
    );
    expect(new URL(await browser.getUrl()).searchParams.has("q")).toBe(false);
  });

  it("waits for text composition to finish before showing or opening history", async () => {
    await configureHomepage();
    await seedHistory();
    await loadHistoryWidget();
    await browser.$("aria/Web search query").click();
    await browser.$("aria/Web search query").execute((input) => {
      input.dispatchEvent(
        new CompositionEvent("compositionstart", { bubbles: true }),
      );
    });
    await browser.$("aria/Web search query").setValue("!! single-merlin");
    await browser.keys("Enter");
    expect(await browser.$$('a[role="option"]')).toHaveLength(0);
    expect(new URL(await browser.getUrl()).pathname).toBe("/home");
    await browser.$("aria/Web search query").execute((input) => {
      input.dispatchEvent(
        new CompositionEvent("compositionend", {
          bubbles: true,
          data: "!! single-merlin",
        }),
      );
    });
    await browser.$('a[role="option"]').waitForDisplayed();
    await browser.keys("Enter");
    await browser.waitUntil(
      async () =>
        new URL(await browser.getUrl()).searchParams.get("single-merlin") ===
        "yes",
    );
  });

  it("dismisses results and provides no web fallback for a history-only miss", async () => {
    await configureHomepage();
    await seedHistory();
    await loadHistoryWidget();
    await browser.$("aria/Web search query").setValue("!! merlinseed");
    await browser
      .$('a[role="option"][aria-selected="true"]')
      .waitForDisplayed();
    await browser.keys("Escape");
    expect(await browser.$$('a[role="option"]')).toHaveLength(0);
    await browser
      .$("aria/Web search query")
      .setValue("!! nonexistent-merlin-result");
    await browser.$("p=No history matches.").waitForDisplayed();
    await browser.keys("Enter");
    expect(new URL(await browser.getUrl()).pathname).toBe("/home");
  });

  it("keeps results separate between multiple widgets and ignores dismissed or removed queries", async () => {
    await configureHomepage();
    await seedHistory();

    const first = createSearchWidgetFixture();
    const second = createSearchWidgetFixture({
      id: "second-search",
      title: "Second search",
      layout: { x: 6, y: 0, w: 6, h: 4 },
    });

    await loadBrowserConfiguration(createWidgetConfiguration([first, second]));
    await browser.$("aria/Web search query").setValue("!! merlinseed");
    await browser.waitUntil(
      async () => (await browser.$$('a[role="option"]')).length === 5,
    );
    await browser.$("aria/Second search query").setValue("!! single-merlin");
    await browser.waitUntil(
      async () => (await browser.$$('a[role="option"]')).length === 1,
    );

    expect(await browser.$('a[role="option"]').getAttribute("href")).toContain(
      "single-merlin",
    );
    await browser.$("=Work").click();
    await browser.$('a[href="/work"][aria-current="page"]').waitForDisplayed();
    expect(await browser.$$('a[role="option"]')).toHaveLength(0);
  });

  it("rejects history from the same hostname on a different configured port", async () => {
    await configureHomepage();
    await seedHistory();

    const otherOrigin = new URL(origin);

    otherOrigin.port = String(Number(otherOrigin.port) + 1);
    await settingsPage.$("#homepage-url").setValue(otherOrigin.href);
    await settingsPage.$("button=Save").click();
    await settingsPage
      .$("p=Saved. Reload your homepage to enable history suggestions.")
      .waitForDisplayed();
    try {
      await loadHistoryWidget();
      await browser.$("aria/Web search query").setValue("!! merlinseed");
      await browser
        .$("p=Enable the Merlin extension for history search.")
        .waitForDisplayed();
      expect(await browser.$$('a[role="option"]')).toHaveLength(0);
    } finally {
      await configureHomepage();
    }
  });

  async function openFirefoxNewTab(): Promise<void> {
    await browser.setMozContext("chrome");
    try {
      const button = await browser.findElement(
        "css selector",
        "#tabs-newtab-button",
      );

      await browser.elementClick(button["element-6066-11e4-a52e-4f735466cecf"]);
    } finally {
      await browser.setMozContext("content");
    }
  }

  it("redirects new tabs only when the saved checkbox is enabled", async () => {
    await configureHomepage();

    const extensionUrl = new URL(await settingsPage.getUrl());
    const extensionOrigin = `${extensionUrl.protocol}//${extensionUrl.host}`;
    const originalTab = await browser.getWindowHandle();
    const existingTabs = new Set(await browser.getWindowHandles());

    await openFirefoxNewTab();

    let disabledTab: WebdriverIO.BrowsingContext | undefined;

    await browser.waitUntil(async () => {
      disabledTab = (await browser.browsingContexts()).find(
        (page) => !existingTabs.has(page.contextId),
      );
      return disabledTab !== undefined;
    });
    expect(await disabledTab!.getUrl()).toBe(`${extensionOrigin}/newtab.html`);
    await disabledTab!.closeWindow();
    await browser.switchToWindow(originalTab);
    await settingsPage.$('input[type="checkbox"]').click();
    await settingsPage.$("button=Save").click();
    await settingsPage
      .$("p=Saved. Reload your homepage to enable history suggestions.")
      .waitForDisplayed();
    try {
      await openFirefoxNewTab();
      await browser.waitUntil(
        async () => (await browser.browsingContexts()).length > 2,
      );

      await browser.waitUntil(async () => {
        for (const page of await browser.browsingContexts()) {
          if (
            page.contextId !== originalTab &&
            page.contextId !== settingsPage.contextId &&
            new URL(await page.getUrl()).origin === origin
          ) {
            await page.closeWindow();
            return true;
          }
        }
        return false;
      });
    } finally {
      await settingsPage.$('input[type="checkbox"]').click();
      await settingsPage.$("button=Save").click();
      await settingsPage
        .$("p=Saved. Reload your homepage to enable history suggestions.")
        .waitForDisplayed();
    }
  });

  it("redirects private new tabs and keeps regular history out of them", async () => {
    await configureHomepage();
    await seedHistory();
    await loadHistoryWidget();

    const querySelector = "aria/Web search query";
    const historyQuery = "!! single-merlin";
    const regularTab = await browser.getWindowHandle();
    const regularTabs = new Set(await browser.getWindowHandles());

    await browser.$(querySelector).setValue(historyQuery);
    await browser.$('a[role="option"]').waitForDisplayed();
    await settingsPage.$('input[type="checkbox"]').click();
    await settingsPage.$("button=Save").click();
    await settingsPage
      .$("p=Saved. Reload your homepage to enable history suggestions.")
      .waitForDisplayed();

    try {
      await browser.setMozContext("chrome");
      try {
        for (const selector of [
          "#PanelUI-menu-button",
          "#appMenu-new-private-window-button2",
        ]) {
          const button = await browser.findElement("css selector", selector);

          await browser.elementClick(
            button["element-6066-11e4-a52e-4f735466cecf"],
          );
        }
      } finally {
        await browser.setMozContext("content");
      }

      let privateTab: string | undefined;

      await browser.waitUntil(async () => {
        privateTab = (await browser.getWindowHandles()).find(
          (handle) => !regularTabs.has(handle),
        );
        return Boolean(privateTab);
      });
      await browser.switchToWindow(privateTab!);
      await openFirefoxNewTab();

      let redirectedTab: WebdriverIO.BrowsingContext | undefined;

      await browser.waitUntil(async () => {
        for (const page of await browser.browsingContexts()) {
          if (
            !regularTabs.has(page.contextId) &&
            page.contextId !== privateTab &&
            new URL(await page.getUrl()).origin === origin
          ) {
            redirectedTab = page;
            return true;
          }
        }
        return false;
      });
      await browser.switchToWindow(redirectedTab!.contextId);
      await browser.setMozContext("chrome");
      try {
        const privateWindows = await browser.findElements(
          "css selector",
          '#main-window[privatebrowsingmode="temporary"]',
        );

        expect(privateWindows).toHaveLength(1);
      } finally {
        await browser.setMozContext("content");
      }
      await browser.$(querySelector).setValue(historyQuery);
      await browser
        .$("p=Enable the Merlin extension for history search.")
        .waitForDisplayed();
      expect(await browser.$$('a[role="option"]')).toHaveLength(0);
    } finally {
      for (const page of await browser.browsingContexts()) {
        if (!regularTabs.has(page.contextId)) {
          await page.closeWindow();
        }
      }
      await browser.switchToWindow(regularTab);
      await configureHomepage();
    }
  });
});
