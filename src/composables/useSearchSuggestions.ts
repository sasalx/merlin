import { computed, onBeforeUnmount, ref, watch } from "vue";

import { loadAutocompleteSuggestions } from "~/api/autocomplete";
import { requestHistory } from "~/widgets/search/history";
import type { HistoryMatch } from "~shared/history";
import type { SearchEngine } from "~shared/search";

export type SearchSuggestion =
  | { kind: "history"; title: string; url: string }
  | { kind: "autocomplete"; title: string; query: string };

type SuggestionStatus = "idle" | "loading" | "ready" | "unavailable";

export function useSearchSuggestions(
  query: () => string,
  widgetId: () => string,
  engine: () => SearchEngine | undefined,
  enabled: () => boolean,
  composing: () => boolean,
) {
  const autocomplete = ref<string[]>([]);
  const history = ref<HistoryMatch[]>([]);
  const autocompleteStatus = ref<SuggestionStatus>("idle");
  const historyStatus = ref<SuggestionStatus>("idle");
  const historyOnly = computed(() => query().trim().startsWith("!!"));
  const selectedIndex = ref(0);
  const results = computed<SearchSuggestion[]>(() => [
    ...history.value.map((match) => ({
      kind: "history" as const,
      title: match.title,
      url: match.url,
    })),
    ...autocomplete.value.map((phrase) => ({
      kind: "autocomplete" as const,
      title: phrase,
      query: phrase,
    })),
  ]);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let controller: AbortController | undefined;
  let selectionMoved = false;

  function dismissSuggestions(): void {
    clearTimeout(timer);
    controller?.abort();
    controller = undefined;
    history.value = [];
    autocomplete.value = [];
    historyStatus.value = "idle";
    autocompleteStatus.value = "idle";
    selectedIndex.value = 0;
    selectionMoved = false;
  }

  function refreshSuggestions(): void {
    dismissSuggestions();

    const trimmedQuery = query().trim();
    const text = historyOnly.value
      ? trimmedQuery.slice(2).trim()
      : trimmedQuery;
    const selectedEngine = engine();

    if (!enabled() || composing() || !text || query().length > 120) {
      return;
    }
    historyStatus.value = "loading";

    const shouldAutocomplete =
      !historyOnly.value && Boolean(selectedEngine?.suggestionUrlTemplate);

    if (shouldAutocomplete) {
      autocompleteStatus.value = "loading";
    }
    timer = setTimeout(() => {
      const request = new AbortController();

      controller = request;
      void requestHistory(text, historyOnly.value ? 5 : 1, request.signal).then(
        (response) => {
          if (controller === request && !request.signal.aborted) {
            history.value = response.matches;
            historyStatus.value = response.available ? "ready" : "unavailable";
          }
        },
      );
      if (shouldAutocomplete && selectedEngine) {
        void loadAutocompleteSuggestions(
          widgetId(),
          selectedEngine.id,
          text,
          request.signal,
        )
          .then((phrases) => {
            if (controller === request && !request.signal.aborted) {
              autocomplete.value = phrases;
              autocompleteStatus.value = "ready";
            }
          })
          .catch(() => {
            if (controller === request && !request.signal.aborted) {
              autocompleteStatus.value = "unavailable";
            }
          });
      }
    }, 100);
  }

  function moveSuggestionSelection(direction: number): void {
    if (results.value.length) {
      selectSearchSuggestion(
        (selectedIndex.value + direction + results.value.length) %
          results.value.length,
      );
    }
  }

  function selectSearchSuggestion(index: number): void {
    if (index >= 0 && index < results.value.length) {
      selectionMoved = true;
      selectedIndex.value = index;
    }
  }

  watch(
    [
      query,
      widgetId,
      enabled,
      composing,
      () => engine()?.id,
      () => engine()?.suggestionUrlTemplate,
    ],
    refreshSuggestions,
    {
      flush: "sync",
    },
  );
  watch(
    results,
    (current, previous) => {
      const selected = previous?.[selectedIndex.value];
      const selectedKey =
        selected?.kind === "history" ? selected.url : selected?.query;
      const nextIndex =
        selectionMoved && selected
          ? current.findIndex(
              (entry) =>
                entry.kind === selected.kind &&
                (entry.kind === "history" ? entry.url : entry.query) ===
                  selectedKey,
            )
          : 0;

      selectedIndex.value = Math.max(0, nextIndex);
    },
    { flush: "sync" },
  );
  onBeforeUnmount(dismissSuggestions);

  return {
    results,
    selectedIndex,
    autocompleteStatus,
    historyStatus,
    historyOnly,
    dismissSuggestions,
    refreshSuggestions,
    moveSuggestionSelection,
    selectSearchSuggestion,
  };
}
