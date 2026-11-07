import { computed, ref } from "vue";

import { isSearchWidget, type SearchWidget } from "~shared/configuration";

export function useWidgetDraft(initialWidget?: SearchWidget) {
  const selectedWidget = ref<SearchWidget | undefined>(
    initialWidget
      ? (JSON.parse(JSON.stringify(initialWidget)) as SearchWidget)
      : undefined,
  );
  const canApplySettings = computed(() => isSearchWidget(selectedWidget.value));

  function selectSearchWidget(): void {
    selectedWidget.value = {
      id: "preview-search",
      type: "search",
      title: "Search",
      engine: "duckduckgo",
      placeholder: "Search the web",
      showTitle: true,
      showButton: true,
      autofocus: false,
      focusShortcut: false,
      layout: { x: 0, y: 0, w: 6, h: 2 },
    };
  }

  function copyWidgetSettings(): SearchWidget | undefined {
    return selectedWidget.value && canApplySettings.value
      ? (JSON.parse(JSON.stringify(selectedWidget.value)) as SearchWidget)
      : undefined;
  }

  return {
    selectedWidget,
    canApplySettings,
    selectSearchWidget,
    copyWidgetSettings,
  };
}
