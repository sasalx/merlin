<script setup lang="ts">
import { computed, ref, useId, useTemplateRef, watch } from "vue";

import BaseButton from "~/components/atoms/BaseButton.vue";
import BaseIcon from "~/components/atoms/BaseIcon.vue";

import {
  buildEngineQueryUrl,
  buildSearchFormTarget,
  buildSearchUrl,
} from "./navigation";
import { useSearchFocus } from "~/composables/useSearchFocus";
import {
  type SearchSuggestion,
  useSearchSuggestions,
} from "~/composables/useSearchSuggestions";
import type { SearchWidget } from "~shared/configuration";

const props = defineProps<{
  settings: SearchWidget;
  editable: boolean;
  preview?: boolean;
}>();
const query = ref("");
const composingQuery = ref(false);
const searchError = ref<string | null>(null);
const searchInput = useTemplateRef<HTMLInputElement>("searchInput");
const suggestionsListId = useId();
const suggestionsAnchor = `--search-${suggestionsListId}`;
const suggestionsPanel = useTemplateRef<HTMLDivElement>("suggestionsPanel");
const searchEnabled = computed(() => !props.preview && !props.editable);
const {
  results: searchSuggestions,
  selectedIndex: selectedSuggestionIndex,
  autocompleteStatus,
  historyStatus,
  historyOnly,
  dismissSuggestions,
  refreshSuggestions,
  moveSuggestionSelection,
  selectSearchSuggestion,
} = useSearchSuggestions(
  () => query.value,
  () => props.settings.id,
  () =>
    props.settings.engines.find(
      (engine) => engine.id === props.settings.engine,
    ),
  () => searchEnabled.value,
  () => composingQuery.value,
);
const searchSubmission = computed(() => {
  if (!searchEnabled.value) {
    return undefined;
  }

  const selectedSuggestion =
    searchSuggestions.value[selectedSuggestionIndex.value];

  if (selectedSuggestion) {
    return buildSearchFormTarget(getSuggestionUrl(selectedSuggestion));
  }
  if (historyOnly.value) {
    return undefined;
  }
  return buildSearchFormTarget(
    buildSearchUrl(
      query.value,
      props.settings.engine,
      props.settings.engines,
      props.settings.bangs,
    ),
  );
});
const suggestionsMessage = computed(() => {
  if (
    !searchEnabled.value ||
    composingQuery.value ||
    searchSuggestions.value.length
  ) {
    return "";
  }
  if (historyOnly.value) {
    if (!query.value.trim().slice(2).trim()) {
      return "";
    }
    if (historyStatus.value === "loading") {
      return "Searching history…";
    }
    if (historyStatus.value === "unavailable") {
      return "Enable the Merlin extension for history search.";
    }
    if (historyStatus.value === "ready") {
      return "No history matches.";
    }
  }
  if (autocompleteStatus.value === "unavailable") {
    return "Autocomplete unavailable.";
  }
  return "";
});

function getSuggestionUrl(suggestion: SearchSuggestion): string | undefined {
  if (!searchEnabled.value) {
    return undefined;
  }
  if (suggestion.kind === "history") {
    return suggestion.url;
  }
  return buildEngineQueryUrl(
    suggestion.query,
    props.settings.engine,
    props.settings.engines,
  );
}

watch(
  [() => searchSuggestions.value.length, suggestionsMessage],
  ([resultCount, message]) => {
    suggestionsPanel.value?.togglePopover(resultCount > 0 || Boolean(message));
  },
  { flush: "post" },
);

function handleSuggestionKeydown(event: KeyboardEvent): void {
  if (event.isComposing || composingQuery.value) {
    if (event.key === "Enter") {
      event.preventDefault();
    }
    return;
  }
  if (event.key === "Escape" && query.value.trim().length > 0) {
    event.preventDefault();
    dismissSuggestions();
  } else if (
    searchSuggestions.value.length &&
    ["ArrowDown", "ArrowUp"].includes(event.key)
  ) {
    event.preventDefault();
    moveSuggestionSelection(event.key === "ArrowDown" ? 1 : -1);
  }
}

useSearchFocus(
  searchInput,
  () => !props.preview && props.settings.autofocus === true,
  () => !props.preview && props.settings.focusShortcut === true,
);

function validateSearchSubmission(event: SubmitEvent): void {
  if (!searchEnabled.value || composingQuery.value) {
    event.preventDefault();
    return;
  }
  if (searchSubmission.value) {
    return;
  }
  event.preventDefault();
  if (query.value.trim() && !historyOnly.value) {
    searchError.value =
      "Enter a search query or a valid http:// or https:// address.";
  }
}
</script>

<template>
  <form
    class="search-widget"
    role="search"
    :aria-label="settings.title"
    :action="searchSubmission?.action"
    method="get"
    @submit="validateSearchSubmission"
  >
    <input
      v-for="(
        [parameterName, parameterValue], index
      ) in searchSubmission?.parameters ?? []"
      :key="index"
      type="hidden"
      :name="parameterName"
      :value="parameterValue"
    />
    <div class="search-widget__control">
      <div
        class="search-widget__field"
        :style="{ anchorName: suggestionsAnchor }"
        :class="{
          'search-widget__field--enter': settings.showButton === false,
        }"
      >
        <BaseIcon name="search" class="search-widget__icon" />
        <input
          ref="searchInput"
          v-model="query"
          type="search"
          role="combobox"
          aria-autocomplete="list"
          :aria-expanded="searchSuggestions.length > 0"
          :aria-controls="
            searchSuggestions.length ? suggestionsListId : undefined
          "
          :aria-activedescendant="
            searchSuggestions.length
              ? `${suggestionsListId}-${selectedSuggestionIndex}`
              : undefined
          "
          :aria-label="`${settings.title} query`"
          :placeholder="settings.placeholder"
          :aria-keyshortcuts="settings.focusShortcut ? 's' : undefined"
          maxlength="120"
          autocomplete="off"
          :disabled="editable"
          @input="searchError = null"
          @focus="refreshSuggestions"
          @blur="dismissSuggestions"
          @compositionstart="composingQuery = true"
          @compositionend="composingQuery = false"
          @keydown="handleSuggestionKeydown"
        />
        <BaseIcon
          v-if="settings.showButton === false"
          name="enter"
          class="search-widget__enter"
        />
      </div>
      <BaseButton
        v-if="settings.showButton !== false"
        type="submit"
        :disabled="editable || !query.trim()"
      >
        Search
      </BaseButton>
    </div>
    <div
      ref="suggestionsPanel"
      popover="manual"
      class="search-widget__suggestions-panel"
      :style="{ positionAnchor: suggestionsAnchor }"
    >
      <ul
        v-if="searchSuggestions.length"
        :id="suggestionsListId"
        class="search-widget__suggestions"
        role="listbox"
        aria-label="Search suggestions"
      >
        <li
          v-for="(match, index) in searchSuggestions"
          :key="match.kind === 'history' ? match.url : match.query"
          role="presentation"
        >
          <a
            :id="`${suggestionsListId}-${index}`"
            :href="getSuggestionUrl(match)"
            role="option"
            tabindex="-1"
            :aria-selected="index === selectedSuggestionIndex"
            @pointerdown.prevent
            @pointermove="selectSearchSuggestion(index)"
          >
            <span>{{ match.title }}</span>
            <small v-if="match.kind === 'history'">{{ match.url }}</small>
          </a>
        </li>
      </ul>
      <p
        v-if="suggestionsMessage"
        class="search-widget__suggestions-message"
        role="status"
      >
        {{ suggestionsMessage }}
      </p>
    </div>
    <p v-if="searchError" class="search-widget__error" role="alert">
      {{ searchError }}
    </p>
  </form>
</template>

<style scoped lang="scss">
.search-widget {
  display: grid;
  align-content: center;
  gap: var(--spacing-sp2);
  min-height: 100%;
  container-type: inline-size;
  &__control {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--spacing-sp1);
    padding: var(--spacing-sp1);
    border: 1px solid var(--color-border-muted);
    border-radius: var(--radius-control);
    background: color-mix(in srgb, var(--color-background) 90%, black);
    &:has(input:focus-visible) {
      outline: 2px solid var(--color-focus-ring);
      outline-offset: -1px;
    }
  }
  &__suggestions-panel {
    position: fixed;
    position-area: bottom;
    position-try-fallbacks: flip-block;
    inset: auto;
    width: anchor-size(width);
    max-height: min(320px, calc(100dvh - var(--spacing-sp8)));
    box-sizing: border-box;
    overflow-y: auto;
    margin: var(--spacing-sp1) 0;
    padding: 0;
    color: var(--color-text);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-control);
    font: inherit;
  }
  &__suggestions {
    margin: 0;
    padding: 0;
    list-style: none;
    a {
      display: block;
      padding: var(--spacing-sp2) var(--spacing-sp3);
      color: inherit;
      text-decoration: none;
      cursor: pointer;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      small {
        display: block;
        color: var(--color-text-muted);
        overflow: hidden;
        text-overflow: ellipsis;
      }
      &[aria-selected="true"] {
        background: var(--color-surface-raised);
      }
    }
  }
  &__suggestions-message {
    margin: 0;
    padding: var(--spacing-sp2) var(--spacing-sp3);
    color: var(--color-text-muted);
    font-size: var(--type-small);
  }
  &__error {
    grid-column: 1 / -1;
    font-size: var(--type-small);
    color: var(--color-danger);
  }
  &__field {
    position: relative;
    display: flex;
    flex: 1;
    min-width: 0;
  }
  &__icon,
  &__enter {
    position: absolute;
    top: 50%;
    transform: translateY(-50%);
    color: var(--color-text-muted);
    pointer-events: none;
  }
  &__icon {
    color: var(--color-accent);
    left: var(--spacing-sp3);
  }
  &__enter {
    right: var(--spacing-sp3);
  }
  input[type="search"] {
    flex: 1;
    width: 0;
    min-width: 0;
    min-height: 44px;
    padding: var(--spacing-sp2) var(--spacing-sp3);
    padding-left: calc(var(--spacing-sp3) * 2 + 18px);
    color: var(--color-text);
    background: transparent;
    border: 0;
    border-radius: var(--radius-control);
    font: inherit;
    &::placeholder {
      color: var(--color-text-muted);
    }
    &:focus-visible {
      outline: none;
    }
  }
  &__field--enter input[type="search"] {
    padding-right: calc(var(--spacing-sp3) * 2 + 18px);
  }
}
@container (max-width: 14rem) {
  .search-widget__control {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 760px) {
  .search-widget input[type="search"] {
    font-size: 1rem;
  }
}
</style>
