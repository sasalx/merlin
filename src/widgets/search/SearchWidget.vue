<script setup lang="ts">
import { ref, useTemplateRef } from "vue";

import BaseButton from "~/components/atoms/BaseButton.vue";
import BaseIcon from "~/components/atoms/BaseIcon.vue";

import { buildSearchUrl } from "./navigation";
import { useSearchFocus } from "~/composables/useSearchFocus";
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

useSearchFocus(
  searchInput,
  () => !props.preview && props.settings.autofocus === true,
  () => !props.preview && props.settings.focusShortcut === true,
);

function submitSearch(): void {
  if (props.preview || props.editable || composingQuery.value) {
    return;
  }

  const destination = buildSearchUrl(
    query.value,
    props.settings.engine,
    props.settings.engines,
    props.settings.bangs,
  );

  if (destination) {
    window.location.assign(destination);
  } else if (query.value.trim()) {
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
    @submit.prevent="submitSearch"
  >
    <div
      class="search-widget__field"
      :class="{ 'search-widget__field--enter': settings.showButton === false }"
    >
      <BaseIcon name="search" class="search-widget__icon" />
      <input
        ref="searchInput"
        v-model="query"
        type="search"
        :aria-label="`${settings.title} query`"
        :placeholder="settings.placeholder"
        :aria-keyshortcuts="settings.focusShortcut ? 's' : undefined"
        maxlength="2048"
        autocomplete="off"
        :disabled="editable"
        @input="searchError = null"
        @compositionstart="composingQuery = true"
        @compositionend="composingQuery = false"
        @keydown.enter="
          ($event.isComposing || composingQuery) && $event.preventDefault()
        "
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
    <p v-if="searchError" class="search-widget__error" role="alert">
      {{ searchError }}
    </p>
  </form>
</template>

<style scoped lang="scss">
.search-widget {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--spacing-sp2);
  min-height: 100%;
  &__error {
    flex-basis: 100%;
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
    left: var(--spacing-sp3);
  }
  &__enter {
    right: var(--spacing-sp3);
  }
  input {
    flex: 1;
    width: 0;
    min-width: 0;
    min-height: 44px;
    padding: var(--spacing-sp2) var(--spacing-sp3);
    padding-left: calc(var(--spacing-sp3) * 2 + 18px);
    color: var(--color-text);
    background: transparent;
    border: 1px solid var(--color-border-muted);
    border-radius: var(--radius-control);
    font: inherit;
  }
  &__field--enter input {
    padding-right: calc(var(--spacing-sp3) * 2 + 18px);
  }
}
@media (max-width: 760px) {
  .search-widget {
    flex-wrap: wrap;
    &__field {
      min-width: 100px;
    }
    input {
      font-size: 1rem;
      min-width: 100px;
    }
  }
}
</style>
