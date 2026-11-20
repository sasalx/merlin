import { computed, ref } from "vue";

import { createRssWidget } from "~/widgets/rss/settings";
import { createSearchWidget } from "~/widgets/search/settings";
import { isValidWidget, type Widget } from "~shared/configuration";

export function useWidgetDraft(initialWidget?: Widget) {
  const selectedWidget = ref<Widget | undefined>(
    initialWidget
      ? (JSON.parse(JSON.stringify(initialWidget)) as Widget)
      : undefined,
  );
  const canApplySettings = computed(() => isValidWidget(selectedWidget.value));

  function selectSearchWidget(): void {
    selectedWidget.value = createSearchWidget();
  }

  function selectRssWidget(): void {
    selectedWidget.value = createRssWidget();
  }

  function copyWidgetSettings(): Widget | undefined {
    return selectedWidget.value && canApplySettings.value
      ? (JSON.parse(JSON.stringify(selectedWidget.value)) as Widget)
      : undefined;
  }

  return {
    selectedWidget,
    canApplySettings,
    selectSearchWidget,
    selectRssWidget,
    copyWidgetSettings,
  };
}
