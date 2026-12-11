import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";

import { loadConfiguration, saveConfiguration } from "~/api/configuration";
import {
  type Configuration,
  type ConfigurationResponse,
  getConfiguredFeeds,
  type GridLayout,
  isValidConfiguration,
  isValidGridLayout,
  isValidWidget,
  maximumFeedSources,
  tabPagePath,
  type Widget,
} from "~shared/configuration";

export function useConfiguration() {
  const saved = ref<ConfigurationResponse>();
  const draft = ref<Configuration>();
  const configuration = computed(
    () => draft.value ?? saved.value?.configuration,
  );
  const savedTheme = computed(() => saved.value?.configuration.theme);
  const editing = computed(() => draft.value !== undefined);
  const activeTabId = ref("home");
  const activeTab = computed(() =>
    configuration.value?.tabs.find((tab) => tab.id === activeTabId.value),
  );
  const activeTabLayout = computed(() =>
    (activeTab.value?.widgets ?? []).map((widget) => ({
      id: widget.id,
      ...widget.layout,
    })),
  );
  const busy = ref(false);
  const initialLoadComplete = ref(false);
  const message = ref<string | null>(null);
  const savedNotificationVisible = ref(false);
  const warning = ref<string | null>(null);
  const warningNotificationVisible = ref(false);
  const canSave = computed(
    () => draft.value !== undefined && isValidConfiguration(draft.value),
  );
  let activeBeforeEdit = "home";
  let activeRequest: AbortController | undefined;

  function getTabPath(tabId: string): string {
    const tab = configuration.value?.tabs.find(
      (candidate) => candidate.id === tabId,
    );

    return tab ? tabPagePath(tab.name) : "/";
  }

  function selectTabFromLocation(current: Configuration): void {
    const pathname = window.location.pathname;
    const selected = current.tabs.find(
      (tab) => tabPagePath(tab.name) === pathname,
    );

    if (selected) {
      activeTabId.value = selected.id;
    } else {
      activeTabId.value = current.tabs[0]?.id ?? "home";
      window.history.replaceState(
        null,
        "",
        getTabPath(activeTabId.value) + window.location.search,
      );
    }
  }

  function navigateToTab(event: MouseEvent, tabId: string): void {
    if (
      !editing.value &&
      (event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey)
    ) {
      return;
    }
    event.preventDefault();
    activeTabId.value = tabId;
    if (!editing.value && window.location.pathname !== getTabPath(tabId)) {
      window.history.pushState(
        null,
        "",
        getTabPath(tabId) + window.location.search,
      );
    }
  }

  function handleHistoryNavigation(): void {
    if (!saved.value) {
      return;
    }
    selectTabFromLocation(saved.value.configuration);
    if (editing.value) {
      activeBeforeEdit = activeTabId.value;
    }
  }

  watch(
    configuration,
    (current) => {
      if (
        current &&
        !current.tabs.some((tab) => tab.id === activeTabId.value)
      ) {
        activeTabId.value = current.tabs[0]?.id ?? "home";
      }
    },
    { deep: true },
  );

  async function requestConfiguration(shouldSave: boolean): Promise<void> {
    if (busy.value) {
      return;
    }

    const request = new AbortController();

    activeRequest = request;
    busy.value = true;
    message.value = null;
    savedNotificationVisible.value = false;
    warningNotificationVisible.value = false;

    const timeout = setTimeout(() => request.abort(), 5000);

    try {
      const result =
        shouldSave && draft.value && saved.value
          ? await saveConfiguration(
              { configuration: draft.value, revision: saved.value.revision },
              request.signal,
            )
          : await loadConfiguration(request.signal);

      if (activeRequest !== request) {
        return;
      }
      saved.value = result;
      warning.value = result.warning;
      warningNotificationVisible.value = result.warning !== null;
      if (shouldSave) {
        draft.value = undefined;
        if (
          !result.configuration.tabs.some((tab) => tab.id === activeTabId.value)
        ) {
          activeTabId.value = result.configuration.tabs[0]?.id ?? "home";
        }
        window.history.replaceState(
          null,
          "",
          getTabPath(activeTabId.value) + window.location.search,
        );
        savedNotificationVisible.value = true;
      } else {
        selectTabFromLocation(result.configuration);
      }
    } catch (error) {
      if (activeRequest === request) {
        message.value =
          shouldSave && error instanceof Error && error.name !== "AbortError"
            ? error.message
            : shouldSave
              ? "Save could not be confirmed. Reload before retrying; your edits are kept here."
              : "Configuration unavailable. Try again.";
      }
    } finally {
      clearTimeout(timeout);
      if (activeRequest === request) {
        busy.value = false;
        initialLoadComplete.value = true;
      }
    }
  }

  function startEditingConfiguration(): void {
    if (!saved.value || busy.value || warning.value) {
      return;
    }
    activeBeforeEdit = activeTabId.value;
    // JSON data only; cloning a Vue proxy with structuredClone would fail.
    draft.value = JSON.parse(
      JSON.stringify(saved.value.configuration),
    ) as Configuration;
    message.value = null;
    savedNotificationVisible.value = false;
  }

  function cancelConfigurationChanges(): void {
    if (busy.value) {
      return;
    }
    draft.value = undefined;
    activeTabId.value = activeBeforeEdit;
    message.value = null;
  }

  function addTab(): void {
    if (!draft.value || draft.value.tabs.length >= 32) {
      return;
    }

    // getRandomValues also works on LAN HTTP origins; randomUUID requires HTTPS.
    const identifier = Array.from(
      crypto.getRandomValues(new Uint8Array(16)),
      (byte) => byte.toString(16).padStart(2, "0"),
    ).join("");
    let name = "New tab";
    let suffix = 2;

    while (
      draft.value.tabs.some(
        (tab) => tabPagePath(tab.name) === tabPagePath(name),
      )
    ) {
      name = `New tab ${suffix++}`;
    }

    const tab = { id: `tab-${identifier}`, name };

    draft.value.tabs.push(tab);
    activeTabId.value = tab.id;
  }

  function removeTab(tabId: string): void {
    if (!draft.value || draft.value.tabs.length <= 1) {
      return;
    }

    const index = draft.value.tabs.findIndex((tab) => tab.id === tabId);

    if (index === -1) {
      return;
    }
    draft.value.tabs.splice(index, 1);
    if (activeTabId.value === tabId) {
      activeTabId.value =
        draft.value.tabs[Math.min(index, draft.value.tabs.length - 1)]?.id ??
        "home";
    }
  }

  function moveTab(tabId: string, direction: -1 | 1): void {
    if (!draft.value) {
      return;
    }

    const index = draft.value.tabs.findIndex((tab) => tab.id === tabId);
    const destination = index + direction;

    if (
      index < 0 ||
      destination < 0 ||
      destination >= draft.value.tabs.length
    ) {
      return;
    }

    const [tab] = draft.value.tabs.splice(index, 1);

    if (tab) {
      draft.value.tabs.splice(destination, 0, tab);
    }
  }

  async function reloadConfiguration(): Promise<void> {
    if (!editing.value) {
      await requestConfiguration(false);
    }
  }

  function updateTabLayout(layout: GridLayout): void {
    if (!draft.value || busy.value || !isValidGridLayout(layout)) {
      return;
    }

    const tab = draft.value.tabs.find(
      (candidate) => candidate.id === activeTabId.value,
    );

    if (tab) {
      for (const widget of tab.widgets ?? []) {
        const position = layout.find((item) => item.id === widget.id);

        if (position) {
          widget.layout = {
            x: position.x,
            y: position.y,
            w: position.w,
            h: position.h,
          };
        }
      }
    }
  }

  function addWidget(settings: Widget): boolean {
    const tab = activeTab.value;

    if (
      !draft.value ||
      busy.value ||
      !tab ||
      (tab.widgets?.length ?? 0) >= 64
    ) {
      return false;
    }

    if (!isValidWidget(settings)) {
      return false;
    }

    const layout = activeTabLayout.value;
    const bottom = layout.reduce(
      (maximum, item) => Math.max(maximum, item.y + item.h),
      0,
    );

    if (bottom + settings.layout.h > 64) {
      message.value =
        "No room below the current cards. Move or remove a card first.";
      return false;
    }

    const identifier = Array.from(
      crypto.getRandomValues(new Uint8Array(16)),
      (byte) => byte.toString(16).padStart(2, "0"),
    ).join("");
    const widget = JSON.parse(JSON.stringify(settings)) as Widget;

    widget.id = `${widget.type}-${identifier}`;
    widget.layout = { ...widget.layout, x: 0, y: bottom };

    if (
      widget.type === "rss" &&
      getConfiguredFeeds(draft.value).length + widget.sources.length >
        maximumFeedSources
    ) {
      message.value = "The feed limit has been reached. Remove a feed first.";
      return false;
    }

    tab.widgets = [...(tab.widgets ?? []), widget];
    return true;
  }

  function updateWidgetSettings(settings: Widget): boolean {
    const widgets = activeTab.value?.widgets;
    const index =
      widgets?.findIndex((candidate) => candidate.id === settings.id) ?? -1;
    const widget = widgets?.[index];

    if (
      !draft.value ||
      busy.value ||
      !widgets ||
      !widget ||
      widget.type !== settings.type
    ) {
      return false;
    }

    const updated = {
      ...(JSON.parse(JSON.stringify(settings)) as Widget),
      id: widget.id,
      layout: { ...widget.layout },
    };

    if (!isValidWidget(updated)) {
      return false;
    }
    if (
      updated.type === "rss" &&
      widget.type === "rss" &&
      getConfiguredFeeds(draft.value).length -
        widget.sources.length +
        updated.sources.length >
        maximumFeedSources
    ) {
      message.value = "The feed limit has been reached. Remove a feed first.";
      return false;
    }
    widgets[index] = updated;
    return true;
  }

  function removeWidget(widgetId: string): void {
    const tab = activeTab.value;

    if (!draft.value || busy.value || !tab) {
      return;
    }
    tab.widgets = (tab.widgets ?? []).filter(
      (widget) => widget.id !== widgetId,
    );
  }

  async function saveConfigurationChanges(): Promise<void> {
    if (canSave.value) {
      await requestConfiguration(true);
    }
  }

  onMounted(() => {
    window.addEventListener("popstate", handleHistoryNavigation);
    void reloadConfiguration();
  });

  onBeforeUnmount(() => {
    window.removeEventListener("popstate", handleHistoryNavigation);
    activeRequest?.abort();
    activeRequest = undefined;
  });

  return {
    configuration,
    savedTheme,
    draft,
    editing,
    activeTabId,
    activeTab,
    activeTabLayout,
    busy,
    initialLoadComplete,
    message,
    savedNotificationVisible,
    warning,
    warningNotificationVisible,
    canSave,
    startEditingConfiguration,
    cancelConfigurationChanges,
    addTab,
    removeTab,
    moveTab,
    reloadConfiguration,
    saveConfigurationChanges,
    getTabPath,
    navigateToTab,
    updateTabLayout,
    addWidget,
    updateWidgetSettings,
    removeWidget,
  };
}
