import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { backgroundImagePath } from "../../shared/backgrounds.ts";
import {
  browser,
  headless,
  origin,
  readSavedBrowserConfiguration,
  resizeBrowserViewport,
  saveAndReloadHomepage,
  setupBrowserTests,
} from "./setup.ts";

describe("Tab backgrounds in Firefox", () => {
  setupBrowserTests();

  let directory: string;
  let imagePath: string;
  let invalidPath: string;

  beforeAll(async () => {
    directory = await mkdtemp(join(tmpdir(), "merlin-background-upload-"));
    imagePath = join(directory, "sunset.png");
    invalidPath = join(directory, "broken.png");
    await sharp({
      create: { width: 640, height: 360, channels: 3, background: "#ad6754" },
    })
      .png()
      .toFile(imagePath);
    await writeFile(invalidPath, "This is not an image.");
  });

  afterAll(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  async function openBackgroundSettings(): Promise<void> {
    await browser.$("aria/Edit homepage").click();
    await browser.$("button=Settings").click();

    const picker = browser.$('select[aria-label="Settings section"]');

    if (await picker.isDisplayed()) {
      await picker.selectByVisibleText("Background");
    } else {
      await browser.$("button=Background").click();
    }
  }

  it("previews, cancels, saves, shares and removes tab backgrounds", async () => {
    await openBackgroundSettings();
    await browser.$("#background-image").setValue(imagePath);
    await browser.$(".homepage--background").waitForExist();
    await browser.$("button=Preview").click();
    await browser.$("#homepage-settings").waitForDisplayed({ reverse: true });
    expect(await browser.$(".homepage--background").isExisting()).toBe(true);
    await browser.$("button=Cancel").click();
    expect(await browser.$(".homepage--background").isExisting()).toBe(false);
    expect(
      (await readSavedBrowserConfiguration()).tabs[0]?.backgroundId,
    ).toBeUndefined();

    await openBackgroundSettings();
    await browser.$("#background-image").setValue(imagePath);
    await browser.$(".homepage--background").waitForExist();
    await saveAndReloadHomepage();

    const saved = (await readSavedBrowserConfiguration()).tabs[0]?.backgroundId;

    expect(saved).toMatch(/^[a-f0-9]{32}$/);
    await browser.reloadSession();
    await browser.url(origin);
    await browser.$("aria/Edit homepage").waitForEnabled();
    expect(
      await browser
        .$(".homepage")
        .execute((element) => getComputedStyle(element).backgroundImage),
    ).toContain(backgroundImagePath(saved!));

    expect(
      await browser.execute(
        async (url) => (await fetch(url)).headers.get("content-type"),
        backgroundImagePath(saved!),
      ),
    ).toBe("image/webp");

    await openBackgroundSettings();
    await browser.$("#background-image").setValue(invalidPath);
    await browser
      .$("p=Choose a valid JPEG, PNG, or WebP image up to 4096 × 4096.")
      .waitForDisplayed();

    expect(
      await browser
        .$(".homepage")
        .execute((element) => getComputedStyle(element).backgroundImage),
    ).toContain(backgroundImagePath(saved!));
    await browser.$("#background-image").setValue(imagePath);
    await browser.waitUntil(async () => {
      const style = await browser
        .$(".homepage")
        .execute((element) => getComputedStyle(element).backgroundImage);

      return style.includes("/api/backgrounds/") && !style.includes(saved!);
    });
    await browser.$("button=Cancel").click();

    await browser.$("=Work").click();
    await openBackgroundSettings();
    if (headless) {
      await resizeBrowserViewport(360, 800);

      const panel = browser.$(".configuration-editor");

      expect(
        await panel.execute(
          (element) => element.scrollWidth <= element.clientWidth,
        ),
      ).toBe(true);
    }
    await browser.$("#background-from-tab").selectByVisibleText("Home");
    await saveAndReloadHomepage();
    expect(
      (await readSavedBrowserConfiguration()).tabs.map(
        (tab) => tab.backgroundId,
      ),
    ).toEqual([saved, saved]);

    await browser.$("=Home").click();
    await openBackgroundSettings();
    await browser.$("button=Remove background").click();
    await saveAndReloadHomepage();
    expect(
      (await readSavedBrowserConfiguration()).tabs.map(
        (tab) => tab.backgroundId,
      ),
    ).toEqual([undefined, saved]);
  });
});
