import { describe, expect, it } from "vitest";

import {
  createSearchWidgetFixture,
  createWidgetConfiguration,
} from "./fixtures.ts";
import {
  browser,
  headless,
  loadBrowserConfiguration,
  readSavedBrowserConfiguration,
  resizeBrowserViewport,
  saveAndReloadHomepage,
  setupBrowserTests,
} from "./setup.ts";

describe("Dashboard grid in Firefox", () => {
  setupBrowserTests();

  async function loadGridFixture(): Promise<void> {
    await loadBrowserConfiguration(
      createWidgetConfiguration([
        createSearchWidgetFixture({ layout: { x: 0, y: 0, w: 4, h: 4 } }),
        createSearchWidgetFixture({
          id: "second-search",
          title: "Second search",
          layout: { x: 6, y: 6, w: 4, h: 4 },
        }),
      ]),
    );
    await browser.$('[gs-id="search-fixture"]').waitForDisplayed();
    await browser.$("aria/Web search query").waitForDisplayed();
  }

  it("keeps cards fixed outside edit mode", async () => {
    await loadGridFixture();

    const card = browser.$('[gs-id="search-fixture"]');
    const originalPosition = await card.getLocation();
    const handle = card.$(".grid-item-handle");

    expect((await handle.getCSSProperty("cursor")).value).not.toBe("move");
    await handle.dragAndDrop({ x: 100, y: 80 }, { duration: 500 });

    const positionAfterDrag = await card.getLocation();

    expect(Math.abs(positionAfterDrag.x - originalPosition.x)).toBeLessThan(1);
    expect(Math.abs(positionAfterDrag.y - originalPosition.y)).toBeLessThan(1);
    expect(
      (await readSavedBrowserConfiguration()).tabs[0]!.widgets![0]!.layout,
    ).toEqual({ x: 0, y: 0, w: 4, h: 4 });
  });

  it("keeps search cards in place when edit controls appear", async () => {
    await loadBrowserConfiguration(
      createWidgetConfiguration([
        createSearchWidgetFixture({
          showTitle: false,
          layout: { x: 0, y: 0, w: 6, h: 3 },
        }),
        createSearchWidgetFixture({
          id: "second-search",
          title: "Second search",
          layout: { x: 0, y: 3, w: 6, h: 4 },
        }),
      ]),
    );

    const first = browser.$('[aria-label="Web search"].widget-host');
    const second = browser.$('[aria-label="Second search"].widget-host');

    await browser.$("aria/Web search query").waitForDisplayed();
    await browser.$("aria/Second search query").waitForDisplayed();
    await browser.waitUntil(
      async () =>
        (await second.getLocation()).y - (await first.getLocation()).y < 180,
    );
    expect((await first.getSize()).height).toBeLessThan(96);
    expect((await second.getLocation()).y).toBeGreaterThanOrEqual(
      (await first.getLocation()).y + (await first.getSize()).height,
    );

    for (const width of [1440, headless ? 420 : 600]) {
      await resizeBrowserViewport(width, 900);
      await browser.$("aria/Web search query").waitForDisplayed();

      const firstSize = await first.getSize();
      const secondPosition = await second.getLocation();

      await browser.$("aria/Edit homepage").click();
      await browser.$("aria/Edit Web search").waitForDisplayed();
      expect(await first.getSize()).toEqual(firstSize);
      expect(await second.getLocation()).toEqual(secondPosition);
      await browser.$("button=Cancel").click();
      expect(await first.getSize()).toEqual(firstSize);
    }
  });

  it("persists real mouse dragging and resizing through Save and reload", async () => {
    await loadGridFixture();
    await browser.$("aria/Edit homepage").click();
    await browser.$("aria/Close homepage settings").click();

    const card = browser.$('[gs-id="search-fixture"]');
    const content = card.$(".grid-stack-item-content");
    const cardSize = await content.getSize();
    const dropIndicator = browser.$(
      ".grid-stack-placeholder > .placeholder-content",
    );

    let dropPosition: { x: number; y: number };

    try {
      await browser
        .action("pointer")
        .move({ origin: card.$(".grid-item-handle") })
        .down()
        .move({ x: 120, y: 80, origin: "pointer", duration: 700 })
        .perform(true);
      await dropIndicator.waitForDisplayed();
      expect(await dropIndicator.getSize()).toEqual(cardSize);
      dropPosition = await dropIndicator.getLocation();
    } finally {
      await browser.releaseActions();
    }

    await browser.waitUntil(
      async () =>
        Number(await card.getAttribute("gs-x")) > 0 ||
        Number(await card.getAttribute("gs-y")) > 0,
    );

    const droppedPosition = await content.getLocation();

    expect(Math.abs(droppedPosition.x - dropPosition.x)).toBeLessThan(1);
    expect(Math.abs(droppedPosition.y - dropPosition.y)).toBeLessThan(1);

    await card
      .$(".ui-resizable-se")
      .dragAndDrop({ x: 100, y: 80 }, { duration: 700 });

    await browser.waitUntil(
      async () =>
        Number(await card.getAttribute("gs-w")) > 4 ||
        Number(await card.getAttribute("gs-h")) > 4,
    );

    const editedLayout = {
      x: Number(await card.getAttribute("gs-x")),
      y: Number(await card.getAttribute("gs-y")),
      w: Number(await card.getAttribute("gs-w")),
      h: Number(await card.getAttribute("gs-h")),
    };

    await saveAndReloadHomepage();
    await browser.$('[gs-id="search-fixture"]').waitForDisplayed();
    expect(
      (await readSavedBrowserConfiguration()).tabs[0]!.widgets![0]!.layout,
    ).toEqual(editedLayout);

    expect(
      Number(await browser.$('[gs-id="search-fixture"]').getAttribute("gs-w")),
    ).toBe(editedLayout.w);

    expect(
      Number(await browser.$('[gs-id="search-fixture"]').getAttribute("gs-y")),
    ).toBe(editedLayout.y);
  });

  it("stacks on mobile and preserves desktop coordinates when saved there", async () => {
    await loadGridFixture();

    const originalLayout = (
      await readSavedBrowserConfiguration()
    ).tabs[0]!.widgets!.map((widget) => widget.layout);

    // Headed Firefox enforces a minimum native window width.
    const narrowWidth = headless ? 420 : 600;

    await resizeBrowserViewport(narrowWidth, 900);
    await browser.$(".dashboard-stack").waitForDisplayed();

    const firstCard = await browser.$("h2=Web search").getLocation();
    const secondCard = await browser.$("h2=Second search").getLocation();

    expect(secondCard.y).toBeGreaterThan(firstCard.y);

    const stackPosition = await browser.$(".dashboard-stack").getLocation();
    const stackSize = await browser.$(".dashboard-stack").getSize();

    expect(stackPosition.x + stackSize.width).toBeLessThanOrEqual(narrowWidth);
    await browser.$("aria/Edit homepage").click();
    await browser.$("#homepage-title").setValue("Mobile save");
    await saveAndReloadHomepage();
    expect(
      (await readSavedBrowserConfiguration()).tabs[0]!.widgets!.map(
        (widget) => widget.layout,
      ),
    ).toEqual(originalLayout);
    await resizeBrowserViewport(1440, 900);
    await browser.$('[gs-id="second-search"]').waitForDisplayed();
    expect(
      Number(await browser.$('[gs-id="second-search"]').getAttribute("gs-x")),
    ).toBe(6);

    expect(
      Number(await browser.$('[gs-id="second-search"]').getAttribute("gs-y")),
    ).toBe(6);
  });

  it("resolves a real drag collision without overlapping saved cards", async () => {
    await loadGridFixture();
    await browser.$("aria/Edit homepage").click();
    await browser.$("aria/Close homepage settings").click();

    const firstCard = browser.$('[gs-id="search-fixture"]');
    const secondCard = browser.$('[gs-id="second-search"]');

    await secondCard
      .$(".grid-item-handle")
      .dragAndDrop(firstCard.$(".grid-item-handle"), { duration: 700 });

    await browser.waitUntil(
      async () =>
        Number(await secondCard.getAttribute("gs-x")) !== 6 ||
        Number(await secondCard.getAttribute("gs-y")) !== 6,
    );
    await saveAndReloadHomepage();

    const widgets = (await readSavedBrowserConfiguration()).tabs[0]!.widgets!;
    const firstLayout = widgets[0]!.layout;
    const secondLayout = widgets[1]!.layout;
    const overlaps =
      firstLayout.x < secondLayout.x + secondLayout.w &&
      firstLayout.x + firstLayout.w > secondLayout.x &&
      firstLayout.y < secondLayout.y + secondLayout.h &&
      firstLayout.y + firstLayout.h > secondLayout.y;

    expect(overlaps).toBe(false);
    expect(secondLayout).not.toEqual({ x: 6, y: 6, w: 4, h: 4 });
    await browser.$('[gs-id="second-search"]').waitForDisplayed();
    expect(
      Number(await browser.$('[gs-id="second-search"]').getAttribute("gs-x")),
    ).toBe(secondLayout.x);
  });

  it("restores card geometry on Cancel without persisting the moved layout", async () => {
    await loadGridFixture();

    const originalConfiguration = await readSavedBrowserConfiguration();

    await browser.$("aria/Edit homepage").click();
    await browser.$("aria/Close homepage settings").click();

    const card = browser.$('[gs-id="search-fixture"]');

    await card
      .$(".grid-item-handle")
      .dragAndDrop({ x: 120, y: 80 }, { duration: 700 });

    await browser.waitUntil(
      async () =>
        Number(await card.getAttribute("gs-x")) > 0 ||
        Number(await card.getAttribute("gs-y")) > 0,
    );
    await browser.$("button=Cancel").click();
    await browser.$("aria/Edit homepage").waitForEnabled();
    expect(Number(await card.getAttribute("gs-x"))).toBe(0);
    expect(Number(await card.getAttribute("gs-y"))).toBe(0);
    expect(await readSavedBrowserConfiguration()).toEqual(
      originalConfiguration,
    );
    await browser.refresh();
    await browser.$('[gs-id="search-fixture"]').waitForDisplayed();
    expect(
      Number(await browser.$('[gs-id="search-fixture"]').getAttribute("gs-x")),
    ).toBe(0);

    expect(
      Number(await browser.$('[gs-id="search-fixture"]').getAttribute("gs-y")),
    ).toBe(0);
  });
});
