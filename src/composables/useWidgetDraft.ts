import { computed, ref } from "vue";

import { createSearchWidget } from "~/widgets/search/settings";
import { isSearchWidget, type SearchWidget } from "~shared/configuration";

export function useWidgetDraft(initialWidget?: SearchWidget) {
  const selectedWidget = ref<SearchWidget | undefined>(
    initialWidget
      ? (JSON.parse(JSON.stringify(initialWidget)) as SearchWidget)
      : undefined,
  );
  const canApplySettings = computed(() => isSearchWidget(selectedWidget.value));

  function selectSearchWidget(): void {
    selectedWidget.value = createSearchWidget();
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
