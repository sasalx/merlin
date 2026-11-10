import { computed, onBeforeUnmount, ref, watch } from "vue";

import { loadAutocompleteSuggestions } from "~/api/autocomplete";
import type { SearchEngine } from "~shared/search";

export interface SearchSuggestion {
  title: string;
  query: string;
}

export function useSearchSuggestions(
  query: () => string,
  widgetId: () => string,
  engine: () => SearchEngine | undefined,
  enabled: () => boolean,
  composing: () => boolean,
) {
  const autocomplete = ref<string[]>([]);
  const autocompleteStatus = ref<"idle" | "loading" | "ready" | "unavailable">(
    "idle",
  );
  const selectedIndex = ref(0);
  const results = computed<SearchSuggestion[]>(() =>
    autocomplete.value.map((phrase) => ({ title: phrase, query: phrase })),
  );
  let timer: ReturnType<typeof setTimeout> | undefined;
  let controller: AbortController | undefined;

  function cancelAutocomplete(): void {
    clearTimeout(timer);
    controller?.abort();
    controller = undefined;
    autocomplete.value = [];
    autocompleteStatus.value = "idle";
  }

  function refreshAutocomplete(): void {
    cancelAutocomplete();
    selectedIndex.value = 0;

    const text = query().trim();
    const selectedEngine = engine();

    if (
      !enabled() ||
      composing() ||
      text.startsWith("!!") ||
      !text ||
      text.length > 120 ||
      !selectedEngine?.suggestionUrlTemplate
    ) {
      return;
    }
    autocompleteStatus.value = "loading";
    timer = setTimeout(async () => {
      const request = new AbortController();

      controller = request;
      try {
        const phrases = await loadAutocompleteSuggestions(
          widgetId(),
          selectedEngine.id,
          text,
          request.signal,
        );

        if (controller === request && !request.signal.aborted) {
          autocomplete.value = phrases;
          autocompleteStatus.value = "ready";
        }
      } catch {
        if (controller === request && !request.signal.aborted) {
          autocompleteStatus.value = "unavailable";
        }
      }
    }, 100);
  }

  function dismissSuggestions(): void {
    cancelAutocomplete();
    selectedIndex.value = 0;
  }

  function refreshSuggestions(): void {
    refreshAutocomplete();
  }

  function moveSuggestionSelection(direction: number): void {
    if (results.value.length) {
      selectedIndex.value =
        (selectedIndex.value + direction + results.value.length) %
        results.value.length;
    }
  }

  watch([query, enabled, composing, engine], refreshAutocomplete, {
    flush: "sync",
    deep: true,
  });
  watch(
    results,
    () => {
      selectedIndex.value = Math.min(
        selectedIndex.value,
        Math.max(0, results.value.length - 1),
      );
    },
    { flush: "sync" },
  );
  onBeforeUnmount(cancelAutocomplete);

  return {
    results,
    selectedIndex,
    autocompleteStatus,
    dismissSuggestions,
    refreshSuggestions,
    moveSuggestionSelection,
  };
}
