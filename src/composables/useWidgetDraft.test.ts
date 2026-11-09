import { describe, expect, it } from "vitest";

import { useWidgetDraft } from "./useWidgetDraft";
import { buildSearchUrl } from "~/widgets/search/navigation";
import type { SearchWidget } from "~shared/configuration";
import { defaultSearchEngines } from "~shared/search";

describe("Widget library customization draft", () => {
  it("starts in the library, validates customization and returns an isolated copy", () => {
    const editor = useWidgetDraft();

    expect(editor.selectedWidget.value).toBeUndefined();
    expect(editor.copyWidgetSettings()).toBeUndefined();
    editor.selectSearchWidget();
    editor.selectedWidget.value!.title = "";
    expect(editor.canApplySettings.value).toBe(false);
    expect(editor.copyWidgetSettings()).toBeUndefined();
    editor.selectedWidget.value!.title = "Web";

    const confirmed = editor.copyWidgetSettings();

    expect(confirmed).toMatchObject({ type: "search", title: "Web" });
    editor.selectedWidget.value!.title = "Later";
    expect(confirmed?.title).toBe("Web");
  });

  it("starts with Google, two engines and an independent YouTube bang", () => {
    const editor = useWidgetDraft();

    editor.selectSearchWidget();

    const widget = editor.copyWidgetSettings()!;

    expect(widget.engine).toBe("google");
    expect(widget.engines?.map((engine) => engine.id)).toEqual([
      "duckduckgo",
      "google",
    ]);
    expect(widget.engines?.every((engine) => !("bang" in engine))).toBe(true);
    expect(widget.bangs).toEqual([
      {
        name: "YouTube",
        bang: "!yt",
        urlTemplate: "https://www.youtube.com/results?search_query={query}",
      },
    ]);

    expect(
      buildSearchUrl(
        "!yt snow & ice",
        widget.engine,
        widget.engines,
        widget.bangs,
      ),
    ).toBe("https://www.youtube.com/results?search_query=snow%20%26%20ice");
  });

  it("keeps existing widgets unchanged while previewing or discarding settings", () => {
    const original: SearchWidget = {
      engines: defaultSearchEngines.map((engine) => ({ ...engine })),
      bangs: [],

      id: "search-test",
      type: "search",
      title: "Search",
      engine: "google",
      placeholder: "Find",
      layout: { x: 1, y: 2, w: 6, h: 2 },
    };
    const editor = useWidgetDraft(original);

    editor.selectedWidget.value!.title = "Changed";
    editor.selectedWidget.value!.layout.x = 3;
    expect(original.title).toBe("Search");
    expect(original.layout.x).toBe(1);
    expect(editor.copyWidgetSettings()).toMatchObject({
      title: "Changed",
      layout: { x: 3 },
    });
    editor.selectedWidget.value = undefined;
    expect(editor.copyWidgetSettings()).toBeUndefined();
    expect(original.title).toBe("Search");
  });

  it("returns to the library and selects fresh defaults", () => {
    const editor = useWidgetDraft();

    editor.selectSearchWidget();
    editor.selectedWidget.value!.placeholder = "Unsaved";
    editor.selectedWidget.value = undefined;
    editor.selectSearchWidget();
    expect(editor.copyWidgetSettings()?.placeholder).toBe("Search the web");
  });
});
