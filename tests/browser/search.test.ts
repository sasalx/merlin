import { describe, expect, it, vi } from "vitest";

import {
  createSearchWidgetFixture,
  createWidgetConfiguration,
} from "./fixtures.ts";
import {
  browser,
  loadBrowserConfiguration,
  origin,
  saveAndReloadHomepage,
  setupBrowserTests,
} from "./setup.ts";
import * as autocompleteProvider from "#server/autocomplete/suggestions";

describe("Search widget in Firefox", () => {
  setupBrowserTests();

  async function addSearchWidgetThroughLibrary(): Promise<void> {
    await browser.$("aria/Edit homepage").click();
    await browser.$("button=+ Add widget").click();
    await browser.$("aria/Available widgets").$("button*=Search").click();
    await browser.$('input[id^="widget-title-"]').setValue("Web search");
    await browser.$("dialog").$("button=Add widget").click();
    await browser.$("dialog").waitForExist({ reverse: true });
    await browser.$("aria/Edit Web search").waitForDisplayed();
  }

  it("discards a newly configured widget when the main edit is cancelled", async () => {
    await addSearchWidgetThroughLibrary();
    await browser.$("button=Cancel").click();
    await browser.$("aria/Edit homepage").waitForEnabled();
    expect(await browser.$('form[role="search"]').isExisting()).toBe(false);
    await browser.refresh();
    await browser.$("aria/Edit homepage").waitForEnabled();
    expect(await browser.$('form[role="search"]').isExisting()).toBe(false);
  });

  it("adds a search widget, saves it and keeps its settings on its own tab", async () => {
    await addSearchWidgetThroughLibrary();
    await saveAndReloadHomepage();
    await browser.$("aria/Web search query").waitForDisplayed();
    await browser.$("=Work").click();
    await browser.$('a[href="/work"][aria-current="page"]').waitForDisplayed();
    expect(await browser.$("aria/Web search query").isExisting()).toBe(false);
    await browser.$("=Home").click();
    await browser.$("aria/Web search query").waitForDisplayed();
  });

  it("edits a saved widget through its dialog and persists its placeholder", async () => {
    await addSearchWidgetThroughLibrary();
    await saveAndReloadHomepage();
    await browser.$("aria/Edit homepage").click();
    await browser.$("aria/Edit Web search").click();
    await browser
      .$('input[id^="widget-placeholder-"]')
      .setValue("Find something");
    await browser.$("dialog").$("button=Apply changes").click();
    await browser.$("dialog").waitForExist({ reverse: true });
    await saveAndReloadHomepage();
    await browser.$("aria/Web search query").waitForDisplayed();
    expect(
      await browser.$("aria/Web search query").getAttribute("placeholder"),
    ).toBe("Find something");
  });

  it("removes a saved widget and keeps it removed after reload", async () => {
    await addSearchWidgetThroughLibrary();
    await saveAndReloadHomepage();
    await browser.$("aria/Edit homepage").click();
    await browser.$("aria/Remove Web search").click();
    await saveAndReloadHomepage();
    expect(await browser.$('form[role="search"]').isExisting()).toBe(false);
  });

  async function loadSearchFixture(
    settings: Parameters<typeof createSearchWidgetFixture>[0] = {},
  ): Promise<void> {
    await loadBrowserConfiguration(
      createWidgetConfiguration([createSearchWidgetFixture(settings)]),
    );
    await browser.$("aria/Web search query").waitForDisplayed();
  }

  async function expectSearchDestination(
    parameter: string,
    expected: string,
  ): Promise<void> {
    await browser.waitUntil(
      async () => new URL(await browser.getUrl()).pathname === "/work",
    );

    const destination = new URL(await browser.getUrl());

    expect(destination.origin).toBe(origin);
    expect(destination.searchParams.get(parameter)).toBe(expected);
  }

  it.each(["Enter", "button"])(
    "submits an encoded query using %s",
    async (submission) => {
      await loadSearchFixture();
      await browser.$("aria/Web search query").setValue("cats & dogs + tea");
      if (submission === "Enter") {
        await browser.keys("Enter");
      } else {
        await browser.$("button=Search").click();
      }
      await expectSearchDestination("q", "cats & dogs + tea");
      expect(new URL(await browser.getUrl()).searchParams.get("engine")).toBe(
        "primary",
      );
    },
  );

  it("uses the default engine selected in widget settings after saving", async () => {
    await loadSearchFixture();
    await browser.$("aria/Edit homepage").click();
    await browser.$("aria/Edit Web search").click();
    await browser
      .$('select[id^="widget-engine-"]')
      .selectByVisibleText("Secondary");
    await browser.$("dialog").$("button=Apply changes").click();
    await browser.$("dialog").waitForExist({ reverse: true });
    await saveAndReloadHomepage();
    await browser.$("aria/Web search query").setValue("new engine");
    await browser.keys("Enter");
    await expectSearchDestination("engine", "secondary");
  });

  it("resolves a bang independently from the default engine", async () => {
    await loadSearchFixture();
    await browser.$("aria/Web search query").setValue("!video music & art");
    await browser.keys("Enter");
    await expectSearchDestination("bang", "video");
    expect(new URL(await browser.getUrl()).searchParams.get("q")).toBe(
      "music & art",
    );
  });

  it("navigates an explicit HTTP address through the search form", async () => {
    await loadSearchFixture();
    await browser
      .$("aria/Web search query")
      .setValue(`${origin}/work?direct=yes`);
    await browser.keys("Enter");
    await expectSearchDestination("direct", "yes");
  });

  it("submits with Enter when the search button is hidden", async () => {
    await loadSearchFixture({ showButton: false });
    expect(await browser.$("button=Search").isExisting()).toBe(false);
    await browser.$("aria/Web search query").setValue("keyboard only");
    await browser.keys("Enter");
    await expectSearchDestination("q", "keyboard only");
  });

  it("keeps empty searches on the current page", async () => {
    await loadSearchFixture();
    expect(await browser.$("button=Search").isEnabled()).toBe(false);
    await browser.$("aria/Web search query").click();
    await browser.keys("Enter");
    expect(await browser.getUrl()).toBe(`${origin}/home`);
  });

  it("focuses search on page load only when autofocus is enabled", async () => {
    await loadSearchFixture({ autofocus: true, showButton: false });

    const input = browser.$("aria/Web search query");
    const bar = browser.$(".search-widget__control");

    await browser.waitUntil(() => input.isFocused());
    expect((await bar.getCSSProperty("outline-width")).value).toBe("2px");
    expect((await input.getCSSProperty("outline-style")).value).toBe("none");
    await loadSearchFixture({ autofocus: false });
    expect(await input.isFocused()).toBe(false);
    expect((await bar.getCSSProperty("outline-style")).value).toBe("none");
  });

  it("handles the optional s shortcut without stealing typed input", async () => {
    await loadSearchFixture({ focusShortcut: true });
    await browser.$("#main").click();
    await browser.keys("s");
    expect(await browser.$("aria/Web search query").isFocused()).toBe(true);
    expect(await browser.$("aria/Web search query").getValue()).toBe("");
    await browser.keys("s");
    expect(await browser.$("aria/Web search query").getValue()).toBe("s");
    await loadSearchFixture({ focusShortcut: false });
    await browser.$("#main").click();
    await browser.keys("s");
    expect(await browser.$("aria/Web search query").isFocused()).toBe(false);
  });

  it("discards widget dialog edits without changing the main draft", async () => {
    await loadSearchFixture();
    await browser.$("aria/Edit homepage").click();
    await browser.$("aria/Edit Web search").click();
    await browser
      .$('input[id^="widget-placeholder-"]')
      .setValue("Discard this");
    await browser.$("dialog").$("button=Cancel").click();
    await browser.$("dialog").waitForExist({ reverse: true });
    await saveAndReloadHomepage();
    expect(
      await browser.$("aria/Web search query").getAttribute("placeholder"),
    ).toBe("Search the web");
  });

  it("blocks invalid engine settings and lets the user correct them", async () => {
    await loadSearchFixture();
    await browser.$("aria/Edit homepage").click();
    await browser.$("aria/Edit Web search").click();
    await browser.$("dialog").$("button=Engines").click();
    await browser
      .$("dialog")
      .$("fieldset:not([disabled])")
      .$("button=+ Add")
      .click();
    expect(await browser.$("p*=Check the title").isExisting()).toBe(false);
    await browser.$("dialog").$("button=Apply changes").click();
    await browser.$("p*=Check the title").waitForDisplayed();
    await browser
      .$('input[id^="engine-template-"]')
      .setValue(`${origin}/work?q={query}`);
    await browser.$("dialog").$("button=Apply changes").click();
    await browser.$("dialog").waitForExist({ reverse: true });
    await saveAndReloadHomepage();
    await browser.$("aria/Edit homepage").click();
    await browser.$("aria/Edit Web search").click();
    await browser.$("dialog").$("button=Engines").click();
    await browser.$("button*=New engine").waitForDisplayed();
  });

  async function mockAutocomplete(
    phrases: string[],
    statusCode = 200,
  ): Promise<void> {
    const response = await browser.mock(`${origin}/api/autocomplete`, {
      method: "post",
    });

    response.respond(
      { suggestions: phrases },
      { statusCode, fetchResponse: false },
    );

    const widget = createSearchWidgetFixture();

    widget.engines[0]!.suggestionUrlTemplate =
      "https://example.com/suggest?q={query}";
    await loadSearchFixture(widget);
  }

  it("shows autocomplete, navigates with arrows and submits the selection", async () => {
    await mockAutocomplete(["first suggestion", "second suggestion"]);
    await browser.$("aria/Web search query").setValue("suggest");
    await browser.$("a=first suggestion").waitForDisplayed();
    expect(
      await browser.$("a=first suggestion").getAttribute("aria-selected"),
    ).toBe("true");

    const inputPosition = await browser
      .$("aria/Web search query")
      .getLocation();
    const optionPosition = await browser.$("a=first suggestion").getLocation();

    expect(optionPosition.y).toBeGreaterThan(inputPosition.y);
    await browser.keys("ArrowDown");
    expect(
      await browser.$("a=second suggestion").getAttribute("aria-selected"),
    ).toBe("true");
    await browser.keys("Enter");
    await expectSearchDestination("q", "second suggestion");
  });

  it("dismisses autocomplete with Escape and submits the original query", async () => {
    await mockAutocomplete(["suggested query"]);
    await browser.$("aria/Web search query").setValue("original query");
    await browser.$("a=suggested query").waitForDisplayed();
    await browser.keys("Escape");
    await browser.$("a=suggested query").waitForExist({ reverse: true });
    await browser.keys("Enter");
    await expectSearchDestination("q", "original query");
  });

  it("allows clicking suggestions extending beyond the widget boundary", async () => {
    await mockAutocomplete([
      "first phrase",
      "second phrase",
      "third phrase",
      "fourth phrase",
      "clicked phrase",
    ]);
    await browser.$("aria/Web search query").setValue("click");
    await browser.$("a=clicked phrase").waitForDisplayed();

    const card = browser.$('[gs-id="search-fixture"]');
    const cardPosition = await card.getLocation();
    const cardSize = await card.getSize();
    const optionPosition = await browser.$("a=clicked phrase").getLocation();

    expect(optionPosition.y).toBeGreaterThan(cardPosition.y + cardSize.height);
    await browser.$("a=clicked phrase").click();
    await expectSearchDestination("q", "clicked phrase");
  });

  it("allows normal search when autocomplete fails", async () => {
    await mockAutocomplete([], 503);
    await browser.$("aria/Web search query").setValue("still works");
    await browser.$("p=Autocomplete unavailable.").waitForDisplayed();
    await browser.keys("Enter");
    await expectSearchDestination("q", "still works");
  });

  it("ignores an older autocomplete request completed after a newer query", async () => {
    let releaseOldRequest: (phrases: string[]) => void = () => {};
    const oldResponse = new Promise<string[]>((resolve) => {
      releaseOldRequest = resolve;
    });
    const provider = vi
      .spyOn(autocompleteProvider, "fetchAutocompleteSuggestions")
      .mockImplementation(async (destination) => {
        return destination.searchParams.get("q") === "older"
          ? oldResponse
          : ["newest suggestion"];
      });
    const widget = createSearchWidgetFixture();

    widget.engines[0]!.suggestionUrlTemplate =
      "https://example.com/suggest?q={query}";
    try {
      await loadSearchFixture(widget);
      await browser.$("aria/Web search query").setValue("older");
      await browser.waitUntil(() =>
        provider.mock.calls.some(
          ([destination]) => destination.searchParams.get("q") === "older",
        ),
      );
      await browser.$("aria/Web search query").setValue("newer");
      await browser.$("a=newest suggestion").waitForDisplayed();
      releaseOldRequest(["obsolete suggestion"]);
      await oldResponse;
      expect(await browser.$("a=obsolete suggestion").isExisting()).toBe(false);
      await browser.keys("Enter");
      await expectSearchDestination("q", "newest suggestion");
    } finally {
      releaseOldRequest([]);
      provider.mockRestore();
    }
  });

  it("does not submit Enter during text composition", async () => {
    await loadSearchFixture();
    await browser.$("aria/Web search query").setValue("composing query");
    await browser.$("aria/Web search query").execute((input) => {
      input.dispatchEvent(
        new CompositionEvent("compositionstart", { bubbles: true }),
      );
    });
    await browser.keys("Enter");
    expect(await browser.getUrl()).toBe(`${origin}/home`);
    expect(await browser.$("aria/Web search query").getValue()).toBe(
      "composing query",
    );

    await browser.$("aria/Web search query").execute((input) => {
      input.dispatchEvent(
        new CompositionEvent("compositionend", {
          bubbles: true,
          data: "composing query",
        }),
      );
    });
    await browser.keys("Enter");
    await expectSearchDestination("q", "composing query");
  });

  it("excludes background controls from dialog keyboard navigation and restores focus on Escape", async () => {
    await loadSearchFixture();
    await browser.$("aria/Edit homepage").click();
    await browser.$("aria/Edit Web search").click();
    await browser.$("dialog").waitForDisplayed();

    const controls = await browser.$("dialog").$$("button, input, select");

    async function expectNoBackgroundFocus(): Promise<void> {
      const focusedElement = await browser.$(await browser.getActiveElement());
      const insideDialog = await browser
        .$("dialog")
        .execute((dialog, focused) => dialog.contains(focused), focusedElement);

      // Native browser-chrome Tab stops expose body as the active element.
      // Application controls behind the modal must never receive focus.
      expect(
        insideDialog || (await focusedElement.getTagName()) === "body",
        `${await focusedElement.getTagName()} ${await focusedElement.getAttribute("id")}`,
      ).toBe(true);
    }

    for (const control of controls) {
      if ((await control.isDisplayed()) && (await control.isEnabled())) {
        await browser.keys("Tab");
        await expectNoBackgroundFocus();
      }
    }
    await browser.keys(["Shift", "Tab"]);
    await expectNoBackgroundFocus();
    await browser.$('input[id^="widget-title-"]').click();
    await browser.keys("Escape");
    await browser.$("dialog").waitForExist({ reverse: true });
    expect(await browser.$("aria/Edit Web search").isFocused()).toBe(true);
  });

  it("adds, edits and removes a custom engine through the widget settings", async () => {
    await loadSearchFixture();
    await browser.$("aria/Edit homepage").click();
    await browser.$("aria/Edit Web search").click();
    await browser.$("dialog").$("button=Engines").click();
    await browser
      .$("dialog")
      .$("fieldset:not([disabled])")
      .$("button=+ Add")
      .click();
    await browser.$('input[id^="engine-name-"]').setValue("Custom");
    await browser
      .$('input[id^="engine-template-"]')
      .setValue(`${origin}/work?custom=first&q={query}`);
    await browser.$("dialog").$("button=Widget").click();
    await browser
      .$('select[id^="widget-engine-"]')
      .selectByVisibleText("Custom");
    await browser.$("dialog").$("button=Apply changes").click();
    await browser.$("dialog").waitForExist({ reverse: true });
    await saveAndReloadHomepage();
    await browser.$("aria/Web search query").setValue("custom search");
    await browser.keys("Enter");
    await expectSearchDestination("custom", "first");
    await browser.$("=Home").click();
    await browser.$("aria/Edit homepage").click();
    await browser.$("aria/Edit Web search").click();
    await browser.$("dialog").$("button=Engines").click();
    await browser.$("button*=Custom").click();
    await browser
      .$('input[id^="engine-template-"]')
      .setValue(`${origin}/work?custom=edited&q={query}`);
    await browser.$("dialog").$("button=Apply changes").click();
    await browser.$("dialog").waitForExist({ reverse: true });
    await saveAndReloadHomepage();
    await browser.$("aria/Web search query").setValue("edited search");
    await browser.keys("Enter");
    await expectSearchDestination("custom", "edited");
    await browser.$("=Home").click();
    await browser.$("aria/Edit homepage").click();
    await browser.$("aria/Edit Web search").click();
    await browser.$("dialog").$("button=Engines").click();
    await browser.$("aria/Remove Custom").click();
    await browser.$("dialog").$("button=Apply changes").click();
    await browser.$("dialog").waitForExist({ reverse: true });
    await saveAndReloadHomepage();
    await browser.$("aria/Web search query").setValue("fallback search");
    await browser.keys("Enter");
    await expectSearchDestination("engine", "primary");
  });

  it("adds, edits and removes an independent custom bang", async () => {
    await loadSearchFixture();
    await browser.$("aria/Edit homepage").click();
    await browser.$("aria/Edit Web search").click();
    await browser.$("dialog").$("button=Bangs").click();
    await browser
      .$("dialog")
      .$("fieldset:not([disabled])")
      .$("button=+ Add")
      .click();
    await browser.$('input[id^="bang-name-"]').setValue("Docs");
    await browser.$('input[id^="bang-trigger-"]').setValue("!docs");
    await browser
      .$('input[id^="bang-template-"]')
      .setValue(`${origin}/work?docs=first&q={query}`);
    await browser.$("dialog").$("button=Apply changes").click();
    await browser.$("dialog").waitForExist({ reverse: true });
    await saveAndReloadHomepage();
    await browser.$("aria/Web search query").setValue("!docs custom query");
    await browser.keys("Enter");
    await expectSearchDestination("docs", "first");
    await browser.$("=Home").click();
    await browser.$("aria/Edit homepage").click();
    await browser.$("aria/Edit Web search").click();
    await browser.$("dialog").$("button=Bangs").click();
    await browser.$("button*=!docs").click();
    await browser
      .$('input[id^="bang-template-"]')
      .setValue(`${origin}/work?docs=edited&q={query}`);
    await browser.$("dialog").$("button=Apply changes").click();
    await browser.$("dialog").waitForExist({ reverse: true });
    await saveAndReloadHomepage();
    await browser.$("aria/Web search query").setValue("!docs edited query");
    await browser.keys("Enter");
    await expectSearchDestination("docs", "edited");
    await browser.$("=Home").click();
    await browser.$("aria/Edit homepage").click();
    await browser.$("aria/Edit Web search").click();
    await browser.$("dialog").$("button=Bangs").click();
    await browser.$("aria/Remove !docs").click();
    await browser.$("dialog").$("button=Apply changes").click();
    await browser.$("dialog").waitForExist({ reverse: true });
    await saveAndReloadHomepage();
    await browser.$("aria/Web search query").setValue("!docs removed query");
    await browser.keys("Enter");
    await expectSearchDestination("engine", "primary");
    expect(new URL(await browser.getUrl()).searchParams.get("q")).toBe(
      "!docs removed query",
    );
  });

  it("keeps !! history-only when the extension is not installed", async () => {
    await mockAutocomplete(["must not be requested"]);

    const requests = await browser.mock(`${origin}/api/autocomplete`, {
      method: "post",
    });

    requests.respond(
      { suggestions: ["must not be shown"] },
      { statusCode: 200, fetchResponse: false },
    );
    await browser.$("aria/Web search query").setValue("!! unavailable history");
    await browser
      .$("p=Enable the Merlin extension for history search.")
      .waitForDisplayed();
    await browser.keys("Enter");
    expect(new URL(await browser.getUrl()).pathname).toBe("/home");
    expect(requests.calls).toHaveLength(0);
  });
});
