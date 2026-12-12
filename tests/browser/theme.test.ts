import { describe, expect, it } from "vitest";

import { createWidgetConfiguration } from "./fixtures.ts";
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

async function openThemeSettings(): Promise<void> {
  await browser.$("aria/Edit homepage").click();
  await browser.$("button=Theme").click();
}

function getHomepageBackground(): Promise<string> {
  return browser
    .$(".homepage")
    .execute((homepage) => getComputedStyle(homepage).backgroundColor);
}

describe("Global color theme in Firefox", () => {
  let holdConfiguration: Promise<void> | undefined;
  let configurationRequests = 0;

  setupBrowserTests({
    async beforeConfigurationLoad() {
      configurationRequests++;
      await holdConfiguration;
    },
  });

  it("waits for the saved theme and shares a single configuration request on reload", async () => {
    const configuration = createWidgetConfiguration([]);

    configuration.theme = { background: "#17213a" };
    await loadBrowserConfiguration(configuration);

    const previousRequests = configurationRequests;
    let releaseResponse: (() => void) | undefined;

    holdConfiguration = new Promise<void>((resolve) => {
      releaseResponse = resolve;
    });
    try {
      await browser.refresh();
      await browser.waitUntil(() => configurationRequests > previousRequests);
      await browser.$("#app[data-v-app]").waitForExist();
      expect(await browser.$(".homepage").isExisting()).toBe(false);
      expect(
        await browser
          .$("html")
          .execute((root) => getComputedStyle(root).backgroundColor),
      ).not.toBe("rgb(40, 42, 54)");
    } finally {
      holdConfiguration = undefined;
      releaseResponse?.();
    }
    await browser.$("aria/Edit homepage").waitForEnabled();
    expect(await getHomepageBackground()).toBe("rgb(23, 33, 58)");
    expect(configurationRequests - previousRequests).toBe(1);
  });

  it("previews valid colors and blocks invalid values until corrected or cancelled", async () => {
    await openThemeSettings();

    const background = browser.$("#theme-background");
    const defaultBackground = await getHomepageBackground();
    const save = browser.$("button=Save");

    await background.setValue("#17213a");
    expect(await getHomepageBackground()).toBe("rgb(23, 33, 58)");
    await background.setValue("#123");
    expect(await background.getAttribute("aria-invalid")).toBe("true");
    expect(await browser.$("#theme-color-format").getText()).toBe(
      "Enter a color in #RRGGBB format.",
    );
    expect(await save.isEnabled()).toBe(false);
    expect(await getHomepageBackground()).toBe(defaultBackground);
    await background.setValue("#293b4c");
    expect(await save.isEnabled()).toBe(true);
    await browser.$("button=Reset").click();
    expect(await getHomepageBackground()).toBe(defaultBackground);
    await background.setValue("#293b4c");
    await browser.$("button=Cancel").click();
    expect(await getHomepageBackground()).toBe(defaultBackground);
    expect((await readSavedBrowserConfiguration()).theme).toBeUndefined();
  });

  it("keeps focus visible and fits the color controls at wide and narrow widths", async () => {
    await openThemeSettings();

    const picker = browser.$("input[type='color']:has(+ #theme-background)");

    expect(await picker.getValue()).toBe("#282a36");
    await browser.keys("Tab");
    expect(await browser.$("button=Background").isFocused()).toBe(true);
    await browser.keys("Tab");
    expect(await browser.$("#theme-preset").isFocused()).toBe(true);
    await browser.keys("Tab");
    expect(await picker.isFocused()).toBe(true);

    const focus = await picker.execute((input) => {
      const styles = getComputedStyle(input);

      return { color: styles.outlineColor, width: styles.outlineWidth };
    });

    expect(focus).toEqual({ color: "rgb(139, 233, 253)", width: "2px" });
    for (const width of headless ? [1440, 280] : [1440]) {
      await resizeBrowserViewport(width, 720);

      const panel = browser.$(".configuration-editor");

      expect(
        await panel.execute(
          (element) => element.scrollWidth <= element.clientWidth,
        ),
      ).toBe(true);
      expect(await browser.$("#theme-focus-ring").isExisting()).toBe(true);
      await browser.$("#theme-focus-ring").scrollIntoView();
      expect(
        await browser
          .$("#theme-focus-ring")
          .isDisplayed({ withinViewport: true }),
      ).toBe(true);
    }
  });

  it("loads saved colors in a fresh session and resets to the saved theme without discarding page edits", async () => {
    await openThemeSettings();
    await browser.$("#theme-background").setValue("#17213a");
    await browser.$("#theme-surface").setValue("#252c40");
    await browser.$("button=Save").click();
    await browser.$("aria/Edit homepage").waitForEnabled();
    expect((await readSavedBrowserConfiguration()).theme).toEqual({
      background: "#17213a",
      surface: "#252c40",
    });
    await browser.reloadSession();
    await browser.url(`${origin}/work`);
    await browser.$("aria/Edit homepage").waitForEnabled();
    expect(await getHomepageBackground()).toBe("rgb(23, 33, 58)");
    expect(
      await browser
        .$(".shell__header")
        .execute((header) => getComputedStyle(header).backgroundColor),
    ).toBe("rgb(37, 44, 64)");

    await browser.$("aria/Edit homepage").click();
    await browser.$("#homepage-title").setValue("Renamed");
    await browser.$("button=Theme").click();
    await browser.$("#theme-preset").selectByVisibleText("Catppuccin Mocha");
    expect(await getHomepageBackground()).toBe("rgb(30, 30, 46)");
    await browser.$("button=Page / tabs").click();
    await browser.$("button=Theme").click();
    expect(await browser.$("#theme-preset").getValue()).toBe(
      "Catppuccin Mocha",
    );
    await browser.$("button=Reset").click();
    expect(await getHomepageBackground()).toBe("rgb(23, 33, 58)");
    await saveAndReloadHomepage();
    expect(await browser.getTitle()).toBe("Renamed");
    expect((await readSavedBrowserConfiguration()).theme).toEqual({
      background: "#17213a",
      surface: "#252c40",
    });
  });

  it("saves a selected variant and allows further color edits", async () => {
    await openThemeSettings();
    await browser.$("#theme-preset").selectByVisibleText("Catppuccin Mocha");
    expect(await browser.$("#theme-background").getValue()).toBe("#1e1e2e");
    await saveAndReloadHomepage();
    expect(await getHomepageBackground()).toBe("rgb(30, 30, 46)");

    await openThemeSettings();

    const preset = browser.$("#theme-preset");

    expect(await preset.getValue()).toBe("Catppuccin Mocha");
    await browser.$("#theme-background").setValue("#293b4c");
    expect(await preset.getValue()).toBe("");
    await browser.$("button=Cancel").click();
    expect(await getHomepageBackground()).toBe("rgb(30, 30, 46)");
  });
});
