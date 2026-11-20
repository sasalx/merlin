<script setup lang="ts">
import type { RssWidget } from "~shared/configuration";

const settings = defineModel<RssWidget>("settings", { required: true });
</script>

<template>
  <fieldset class="rss-settings">
    <legend>RSS widget</legend>
    <label :for="`rss-title-${settings.id}`">Title</label>
    <input
      :id="`rss-title-${settings.id}`"
      v-model="settings.title"
      maxlength="16"
      required
    />
    <label :for="`rss-url-${settings.id}`">Feed URL</label>
    <input
      :id="`rss-url-${settings.id}`"
      v-model.trim="settings.source.url"
      type="url"
      maxlength="120"
      placeholder="https://example.com/feed.xml"
      required
    />
    <label :for="`rss-refresh-${settings.id}`">
      Refresh interval (minutes)
    </label>
    <input
      :id="`rss-refresh-${settings.id}`"
      v-model.number="settings.source.refreshMinutes"
      type="number"
      min="5"
      max="1440"
      required
    />
    <label :for="`rss-limit-${settings.id}`">Article limit</label>
    <input
      :id="`rss-limit-${settings.id}`"
      v-model.number="settings.itemLimit"
      type="number"
      min="1"
      max="100"
      required
    />
    <label class="rss-settings__toggle">
      <input v-model="settings.showTitle" type="checkbox" />
      Show title
    </label>
    <label class="rss-settings__toggle">
      <input v-model="settings.showSource" type="checkbox" />
      Show source
    </label>
    <label class="rss-settings__toggle">
      <input v-model="settings.showTimestamp" type="checkbox" />
      Show timestamps
    </label>
    <label class="rss-settings__toggle">
      <input v-model="settings.showExcerpt" type="checkbox" />
      Show excerpts
    </label>
  </fieldset>
</template>

<style scoped lang="scss">
.rss-settings {
  display: grid;
  gap: var(--spacing-sp2);
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
  legend {
    margin-bottom: var(--spacing-sp4);
    color: var(--color-text-muted);
  }
  input:not([type="checkbox"]) {
    width: 100%;
    min-width: 0;
    min-height: 44px;
    padding: var(--spacing-sp2) var(--spacing-sp3);
    color: var(--color-text);
    background: var(--color-surface);
    border: 1px solid var(--color-border-muted);
    border-radius: var(--radius-control);
    font: inherit;
  }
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
}
</style>
