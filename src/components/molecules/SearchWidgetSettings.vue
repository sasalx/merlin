<script setup lang="ts">
import type { SearchWidget } from "~shared/configuration";

const settings = defineModel<SearchWidget>("settings", { required: true });
</script>

<template>
  <fieldset class="search-settings">
    <legend>Search widget</legend>
    <label :for="`widget-title-${settings.id}`">Title</label>
    <input
      :id="`widget-title-${settings.id}`"
      v-model="settings.title"
      required
      maxlength="16"
    />
    <label :for="`widget-engine-${settings.id}`">Default engine</label>
    <select :id="`widget-engine-${settings.id}`" v-model="settings.engine">
      <option value="duckduckgo">DuckDuckGo</option>
      <option value="google">Google</option>
      <option value="bing">Bing</option>
    </select>
    <label :for="`widget-placeholder-${settings.id}`">Placeholder</label>
    <input
      :id="`widget-placeholder-${settings.id}`"
      v-model="settings.placeholder"
      required
      maxlength="24"
    />
    <label class="search-settings__toggle">
      <input
        :checked="settings.showTitle !== false"
        type="checkbox"
        @change="
          settings.showTitle = ($event.target as HTMLInputElement).checked
        "
      />
      Show title
    </label>
    <label class="search-settings__toggle">
      <input
        :checked="settings.showButton !== false"
        type="checkbox"
        @change="
          settings.showButton = ($event.target as HTMLInputElement).checked
        "
      />
      Show search button
    </label>
    <label class="search-settings__toggle">
      <input v-model="settings.autofocus" type="checkbox" />
      Autofocus on page load
    </label>
    <label class="search-settings__toggle">
      <input v-model="settings.focusShortcut" type="checkbox" />
      Press s to focus search
    </label>
  </fieldset>
</template>

<style scoped lang="scss">
.search-settings {
  display: grid;
  gap: var(--spacing-sp2);
  &__toggle {
    display: flex;
    align-items: center;
    gap: var(--spacing-sp2);
    min-height: 44px;
    input {
      width: auto;
      min-height: auto;
    }
  }
  input:not([type="checkbox"]) {
    width: 100%;
    min-width: 0;
    min-height: 44px;
    padding: var(--spacing-sp2) var(--spacing-sp3);
    color: var(--color-text);
    background: transparent;
    border: 1px solid var(--color-border-muted);
    border-radius: var(--radius-control);
    font: inherit;
  }
  select {
    min-height: 44px;
    width: 100%;
    color: var(--color-text);
    background: var(--color-surface);
    border: 1px solid var(--color-border-muted);
    border-radius: var(--radius-control);
    font: inherit;
  }
}
</style>
