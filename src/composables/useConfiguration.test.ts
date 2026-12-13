import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRenderer, nextTick } from "vue";

import { loadConfiguration, saveConfiguration } from "~/api/configuration";
import { useConfiguration } from "~/composables/useConfiguration";
import { createRssWidget } from "~/widgets/rss/settings";
import { createSearchWidget } from "~/widgets/search/settings";
import {
  type ConfigurationResponse,
  maximumGridRows,
  type SearchWidget,
} from "~shared/configuration";

vi.mock("~/api/configuration", () => ({
  loadConfiguration: vi.fn(),
  saveConfiguration: vi.fn(),
}));

const original: ConfigurationResponse = {
  configuration: {
    version: 2,
    title: "Merlin",
    tabs: [
      { id: "home", name: "Home" },
      { id: "work", name: "Work" },
    ],
  },
  revision: "a".repeat(64),
  warning: null,
};
let editor: ReturnType<typeof useConfiguration>;
let unmount: () => void;

beforeEach(async () => {
  const location = { pathname: "/", search: "" };
  const historyEvents = new EventTarget();

  vi.stubGlobal("window", {
    location,
    addEventListener: historyEvents.addEventListener.bind(historyEvents),
    removeEventListener: historyEvents.removeEventListener.bind(historyEvents),
    dispatchEvent: historyEvents.dispatchEvent.bind(historyEvents),
    history: {
      pushState: vi.fn((_state: unknown, _title: string, url: string) => {
        location.pathname = url;
      }),
      replaceState: vi.fn((_state: unknown, _title: string, url: string) => {
        location.pathname = url;
      }),
    },
  });
  vi.mocked(loadConfiguration).mockResolvedValue(structuredClone(original));

  // Mount the real composable with Vue's renderer; no DOM dependency is needed.
  const renderer = createRenderer<object, object>({
    patchProp() {},
    insert() {},
    remove() {},
    createElement: () => ({}),
    createText: () => ({}),
    createComment: () => ({}),
    setText() {},
    setElementText() {},
    parentNode: () => null,
    nextSibling: () => null,
  });
  const app = renderer.createApp({
    setup() {
      editor = useConfiguration();
      return () => null;
    },
  });

  app.mount({});
  unmount = () => app.unmount();
  await vi.waitFor(() => expect(editor.busy.value).toBe(false));
});

afterEach(() => {
  unmount();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

describe("Configuration editing", () => {
  it("adds RSS settings to the draft and preserves geometry when editing", async () => {
    editor.startEditingConfiguration();

    const rss = createRssWidget();

    rss.sources[0]!.url = "https://example.com/feed.xml";
    expect(editor.addWidget(rss)).toBe(true);

    const widget = editor.activeTab.value!.widgets![0]!;

    expect(widget).toMatchObject({
      type: "rss",
      layout: { h: 18 },
      sources: rss.sources,
    });
    expect(widget.id).toMatch(/^rss-/);
    expect(editor.canSave.value).toBe(true);
    expect(
      editor.updateWidgetSettings({
        ...rss,
        id: widget.id,
        title: "Updated",
        layout: { x: 4, y: 10, w: 2, h: 2 },
      }),
    ).toBe(true);

    expect(editor.activeTab.value?.widgets?.[0]).toMatchObject({
      title: "Updated",
      layout: { x: 0, y: 0, w: 6, h: 18 },
    });

    expect(
      editor.updateWidgetSettings({ ...createSearchWidget(), id: widget.id }),
    ).toBe(false);
    editor.cancelConfigurationChanges();
    expect(editor.activeTab.value?.widgets).toBeUndefined();
    expect(saveConfiguration).not.toHaveBeenCalled();
  });

  it("adds and removes search cards in the active draft and Cancel discards them", async () => {
    editor.addWidget(createSearchWidget());
    expect(editor.activeTab.value?.widgets).toBeUndefined();
    editor.startEditingConfiguration();
    editor.addWidget(createSearchWidget());
    editor.addWidget(createSearchWidget());

    const widgets = editor.activeTab.value!.widgets!.filter(
      (widget): widget is SearchWidget => widget.type === "search",
    );
    const layout = editor.activeTabLayout.value;

    expect(widgets).toHaveLength(2);
    expect(widgets[0]?.id).not.toBe(widgets[1]?.id);
    expect(layout.map((item) => item.y)).toEqual([0, 4]);
    expect(editor.canSave.value).toBe(true);
    widgets[0]!.engine = "duckduckgo";
    editor.activeTabId.value = "work";
    expect(editor.activeTab.value?.widgets).toBeUndefined();
    editor.addWidget(createSearchWidget());
    editor.activeTabId.value = "home";
    expect(editor.activeTab.value?.widgets?.[0]).toHaveProperty(
      "engine",
      "duckduckgo",
    );
    editor.removeWidget(widgets[0]!.id);
    expect(editor.activeTab.value?.widgets).toHaveLength(1);
    expect(editor.activeTabLayout.value).toHaveLength(1);
    editor.cancelConfigurationChanges();
    expect(editor.activeTab.value?.widgets).toBeUndefined();
    expect(saveConfiguration).not.toHaveBeenCalled();
  });

  it("applies modal settings only on confirmation and main Cancel restores the saved state", () => {
    editor.startEditingConfiguration();
    editor.addWidget(createSearchWidget());

    const widget = editor.activeTab.value!.widgets![0]! as SearchWidget;
    const dialogSettings = JSON.parse(JSON.stringify(widget)) as typeof widget;

    dialogSettings.title = "Changed";
    dialogSettings.layout.x = 4;
    expect(widget.title).toBe("Search");
    expect(editor.updateWidgetSettings(dialogSettings)).toBe(true);

    const activeWidget = editor.activeTab.value!.widgets![0]!;

    expect(activeWidget.title).toBe("Changed");
    expect(activeWidget.layout.x).toBe(0);
    dialogSettings.title = "Later";
    expect(activeWidget.title).toBe("Changed");
    expect(
      editor.updateWidgetSettings({
        ...dialogSettings,
        placeholder: "a".repeat(25),
      }),
    ).toBe(false);
    expect(activeWidget.title).toBe("Changed");
    editor.cancelConfigurationChanges();
    expect(editor.activeTab.value?.widgets).toBeUndefined();
    expect(saveConfiguration).not.toHaveBeenCalled();
    expect(editor.updateWidgetSettings(dialogSettings)).toBe(false);
  });

  it("adds customized library widgets with fresh IDs and independent settings", () => {
    editor.startEditingConfiguration();
    editor.addWidget(createSearchWidget());

    const settings = JSON.parse(
      JSON.stringify(editor.activeTab.value!.widgets![0]!),
    ) as SearchWidget;

    settings.title = "Web";
    settings.engine = "custom";
    settings.showButton = false;
    settings.engines = [
      {
        id: "custom",
        name: "Custom",
        urlTemplate: "https://example.com/search?q={query}",
      },
    ];
    expect(editor.addWidget(settings)).toBe(true);
    expect(editor.activeTab.value!.widgets![1]).toMatchObject({
      title: "Web",
      engine: "custom",
      showButton: false,
      layout: { y: 4 },
    });
    expect(editor.activeTab.value!.widgets![1]!.id).not.toBe(settings.id);
    settings.engines[0]!.name = "Updated";
    expect(editor.activeTab.value!.widgets![1]).toHaveProperty(
      "engines.0.name",
      "Custom",
    );
    expect(editor.addWidget({ ...settings, title: "" })).toBe(false);
    expect(editor.activeTab.value!.widgets).toHaveLength(2);
  });

  it("refuses to add cards beyond the grid boundary", () => {
    editor.startEditingConfiguration();
    editor.addWidget(createSearchWidget());
    editor.updateTabLayout([
      {
        id: editor.activeTabLayout.value[0]!.id,
        x: 0,
        y: 0,
        w: 12,
        h: maximumGridRows,
      },
    ]);
    editor.addWidget(createSearchWidget());
    expect(editor.activeTab.value?.widgets).toHaveLength(1);
    expect(editor.message.value).toContain("No room");
    expect(editor.canSave.value).toBe(true);
  });

  it("keeps widget geometry previews per tab and Cancel discards them", () => {
    editor.startEditingConfiguration();
    editor.addWidget(createSearchWidget());

    const homeId = editor.activeTabLayout.value[0]!.id;

    editor.updateTabLayout([{ id: homeId, x: 1, y: 2, w: 2, h: 2 }]);
    expect(editor.activeTab.value?.widgets?.[0]?.layout).toEqual({
      x: 1,
      y: 2,
      w: 2,
      h: 2,
    });
    editor.activeTabId.value = "work";
    expect(editor.activeTabLayout.value).toEqual([]);
    editor.addWidget(createSearchWidget());

    const workId = editor.activeTabLayout.value[0]!.id;

    editor.updateTabLayout([{ id: workId, x: 2, y: 1, w: 1, h: 1 }]);
    editor.activeTabId.value = "home";
    expect(editor.activeTabLayout.value[0]?.y).toBe(2);
    editor.cancelConfigurationChanges();
    expect(editor.activeTabLayout.value).toEqual([]);
    expect(saveConfiguration).not.toHaveBeenCalled();
    editor.updateTabLayout([{ id: homeId, x: 0, y: 0, w: 1, h: 1 }]);
    expect(editor.activeTabLayout.value).toEqual([]);
  });

  it("canonicalizes the homepage and selects a tab from its page URL", async () => {
    expect(window.location.pathname).toBe("/home");
    window.location.pathname = "/work";
    await editor.reloadConfiguration();
    expect(editor.activeTabId.value).toBe("work");
    expect(editor.getTabPath("work")).toBe("/work");
  });

  it("switches tabs without reloading and follows Back/Forward history", () => {
    const event = {
      button: 0,
      preventDefault: vi.fn(),
    } as unknown as MouseEvent;

    editor.navigateToTab(event, "work");
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(editor.activeTabId.value).toBe("work");
    expect(window.location.pathname).toBe("/work");
    expect(window.history.pushState).toHaveBeenCalledOnce();
    window.location.pathname = "/home";
    window.dispatchEvent(new Event("popstate"));
    expect(editor.activeTabId.value).toBe("home");
    window.location.pathname = "/work";
    window.dispatchEvent(new Event("popstate"));
    expect(editor.activeTabId.value).toBe("work");
    expect(loadConfiguration).toHaveBeenCalledTimes(1);
  });

  it("preserves modified link clicks and keeps edit previews off the URL", () => {
    const modified = {
      button: 0,
      ctrlKey: true,
      preventDefault: vi.fn(),
    } as unknown as MouseEvent;

    editor.navigateToTab(modified, "work");
    expect(modified.preventDefault).not.toHaveBeenCalled();
    editor.startEditingConfiguration();

    const event = {
      button: 0,
      preventDefault: vi.fn(),
    } as unknown as MouseEvent;

    editor.navigateToTab(event, "work");
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(editor.activeTabId.value).toBe("work");
    expect(window.location.pathname).toBe("/home");
    editor.cancelConfigurationChanges();
    expect(editor.activeTabId.value).toBe("home");
  });

  it("updates the page URL when a selected new tab is saved", async () => {
    editor.startEditingConfiguration();
    editor.addTab();
    vi.mocked(saveConfiguration).mockResolvedValue({
      configuration: JSON.parse(JSON.stringify(editor.draft.value)),
      warning: null,
      revision: "b".repeat(64),
    });
    await editor.saveConfigurationChanges();
    expect(window.location.pathname).toBe("/new-tab");
  });

  it("previews title/tab edits and Cancel restores settings/selection without writes", async () => {
    editor.activeTabId.value = "work";
    editor.startEditingConfiguration();
    editor.draft.value!.title = "Preview";
    editor.removeTab("work");
    await nextTick();
    expect(editor.configuration.value?.title).toBe("Preview");
    expect(editor.activeTabId.value).toBe("home");
    editor.cancelConfigurationChanges();
    await nextTick();
    expect(editor.configuration.value?.title).toBe("Merlin");
    expect(editor.activeTabId.value).toBe("work");
    expect(editor.configuration.value).toEqual(original.configuration);
    expect(saveConfiguration).not.toHaveBeenCalled();
  });

  it("adds, renames, reorders and removes tabs but keeps the last tab", () => {
    editor.startEditingConfiguration();
    editor.addTab();

    const addedId = editor.activeTabId.value;

    expect(addedId).toMatch(/^tab-[a-f0-9]{32}$/);
    expect(editor.draft.value!.tabs).toHaveLength(3);
    editor.draft.value!.tabs[2]!.name = "Personal";
    editor.moveTab(addedId, -1);
    expect(editor.draft.value!.tabs.map((tab) => tab.name)).toEqual([
      "Home",
      "Personal",
      "Work",
    ]);
    editor.removeTab("home");
    editor.removeTab("work");
    editor.removeTab(addedId);
    expect(editor.draft.value!.tabs).toEqual([
      { id: addedId, name: "Personal" },
    ]);
  });

  it("saves the preview with its original revision and exits edit mode", async () => {
    editor.startEditingConfiguration();
    editor.draft.value!.tabs[0]!.name = "Renamed";

    const expected = structuredClone(original);

    expected.configuration.tabs[0]!.name = "Renamed";
    expected.revision = "b".repeat(64);
    vi.mocked(saveConfiguration).mockResolvedValue(expected);
    await editor.saveConfigurationChanges();
    expect(saveConfiguration).toHaveBeenCalledWith(
      { configuration: expected.configuration, revision: original.revision },
      expect.any(AbortSignal),
    );
    expect(editor.editing.value).toBe(false);
    expect(editor.configuration.value).toEqual(expected.configuration);
    expect(editor.savedNotificationVisible.value).toBe(true);
    expect(editor.message.value).toBeNull();
  });

  it("keeps editing blocked after the configuration warning is dismissed", async () => {
    vi.mocked(loadConfiguration).mockResolvedValue({
      ...original,
      warning: "Invalid configuration.",
    });
    await editor.reloadConfiguration();
    expect(editor.warningNotificationVisible.value).toBe(true);
    editor.warningNotificationVisible.value = false;
    editor.startEditingConfiguration();
    expect(editor.editing.value).toBe(false);
    await editor.reloadConfiguration();
    expect(editor.warningNotificationVisible.value).toBe(true);
  });

  it("retains the draft on conflict and requires Cancel before reload", async () => {
    editor.startEditingConfiguration();
    editor.draft.value!.title = "Unsaved";
    vi.mocked(saveConfiguration).mockRejectedValue(
      new Error("Configuration changed. Cancel and reload."),
    );
    await editor.saveConfigurationChanges();
    expect(editor.editing.value).toBe(true);
    expect(editor.draft.value!.title).toBe("Unsaved");
    expect(editor.message.value).toContain("Cancel and reload");
    await editor.reloadConfiguration();
    expect(loadConfiguration).toHaveBeenCalledTimes(1);
    editor.cancelConfigurationChanges();
    await editor.reloadConfiguration();
    expect(loadConfiguration).toHaveBeenCalledTimes(2);
    expect(editor.configuration.value!.title).toBe("Merlin");
  });

  it("prevents invalid names from being saved", async () => {
    editor.startEditingConfiguration();
    editor.draft.value!.tabs[0]!.name = " ";
    expect(editor.canSave.value).toBe(false);
    await editor.saveConfigurationChanges();
    expect(saveConfiguration).not.toHaveBeenCalled();
  });

  it("ignores a late response after unmount", async () => {
    let complete: (result: ConfigurationResponse) => void = () => {};

    vi.mocked(loadConfiguration).mockImplementation(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );

    const request = editor.reloadConfiguration();
    const signal = vi.mocked(loadConfiguration).mock.calls.at(-1)![0];

    unmount();
    expect(signal.aborted).toBe(true);

    const updated = structuredClone(original);

    updated.configuration.title = "Late response";
    complete(updated);
    await request;
    expect(editor.configuration.value!.title).toBe("Merlin");
  });
});
