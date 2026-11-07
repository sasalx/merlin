import { describe, expect, it } from "vitest";

import { useWidgetDraft } from "./useWidgetDraft";
import type { SearchWidget } from "~shared/configuration";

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

  it("keeps existing widgets unchanged while previewing or discarding settings", () => {
    const original: SearchWidget = {
      id: "search-test",
      type: "search",
      title: "Search",
      engine: "bing",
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
