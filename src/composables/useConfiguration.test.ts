import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRenderer, nextTick } from "vue";

import { loadConfiguration, saveConfiguration } from "~/api/configuration";
import { useConfiguration } from "~/composables/useConfiguration";
import type { ConfigurationResponse } from "~shared/configuration";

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
  vi.stubGlobal("document", { title: "Merlin" });

  const location = { pathname: "/" };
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
  it("keeps layout previews per tab and Cancel discards them", () => {
    editor.startEditingConfiguration();
    editor.updateTabLayout([{ id: "large", x: 0, y: 0, w: 2, h: 2 }]);
    expect(editor.activeTab.value?.layout).toHaveLength(1);
    editor.activeTabId.value = "work";
    expect(editor.activeTab.value?.layout).toBeUndefined();
    editor.updateTabLayout([{ id: "small", x: 2, y: 1, w: 1, h: 1 }]);
    expect(editor.activeTab.value?.layout?.[0]?.id).toBe("small");
    editor.activeTabId.value = "home";
    expect(editor.activeTab.value?.layout?.[0]?.id).toBe("large");
    editor.cancelConfigurationChanges();
    expect(editor.activeTab.value?.layout).toBeUndefined();
    expect(saveConfiguration).not.toHaveBeenCalled();
    editor.updateTabLayout([{ id: "not-editable", x: 0, y: 0, w: 1, h: 1 }]);
    expect(editor.activeTab.value?.layout).toBeUndefined();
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
    expect(document.title).toBe("Preview");
    expect(editor.activeTabId.value).toBe("home");
    editor.cancelConfigurationChanges();
    await nextTick();
    expect(document.title).toBe("Merlin");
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
    expect(editor.message.value).toBe("Saved.");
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
