<script setup lang="ts">
import { computed, ref } from "vue";

import BaseButton from "~/components/atoms/BaseButton.vue";
import BaseIcon from "~/components/atoms/BaseIcon.vue";
import BackgroundSettings from "~/components/molecules/BackgroundSettings.vue";
import ThemeSettings from "~/components/molecules/ThemeSettings.vue";

import type { Configuration } from "~shared/configuration";
import { isHexColor, type Theme } from "~shared/theme";

const configuration = defineModel<Configuration>({ required: true });
const panels = ["Page / tabs", "Theme", "Background"] as const;
const activePanel = ref<(typeof panels)[number]>("Page / tabs");

const props = defineProps<{
  busy: boolean;
  canSave: boolean;
  savedTheme: Theme | undefined;
  activeTabId: string;
}>();

defineEmits<{
  close: [];
  add: [];
  remove: [tabId: string];
  move: [tabId: string, direction: -1 | 1];
  uploading: [isUploading: boolean];
}>();

const activeTab = computed(() =>
  configuration.value.tabs.find((tab) => tab.id === props.activeTabId),
);

function updateTheme(theme: Theme | undefined): void {
  if (theme) {
    configuration.value.theme = theme;
  } else {
    delete configuration.value.theme;
  }
}

function updateGlobalTransparency(transparency: number | undefined): void {
  if (transparency === undefined) {
    delete configuration.value.widgetTransparency;
  } else {
    configuration.value.widgetTransparency = transparency;
  }
}

function updateTabBackground(backgroundId: string | undefined): void {
  if (!activeTab.value) {
    return;
  }
  if (backgroundId) {
    activeTab.value.backgroundId = backgroundId;
  } else {
    delete activeTab.value.backgroundId;
  }
}
</script>

<template>
  <aside class="configuration-editor" aria-label="Homepage settings">
    <BaseButton
      class="configuration-editor__close"
      variant="quiet"
      aria-label="Close homepage settings"
      @click="$emit('close')"
    >
      <BaseIcon name="close" />
    </BaseButton>
    <nav
      class="configuration-editor__navigation"
      aria-label="Settings sections"
    >
      <BaseButton
        v-for="panel in panels"
        :key="panel"
        variant="quiet"
        :aria-pressed="activePanel === panel"
        @click="activePanel = panel"
      >
        {{ panel }}
      </BaseButton>
    </nav>
    <fieldset
      v-if="activePanel === 'Page / tabs'"
      :disabled="busy"
      aria-label="Page and tab settings"
    >
      <p class="configuration-editor__desktop-note">
        Arrange cards on a wider screen.
      </p>
      <label for="homepage-title">Page title</label>
      <input
        id="homepage-title"
        v-model="configuration.title"
        maxlength="16"
        required
      />
      <div class="configuration-editor__heading">
        <h2>Tabs</h2>
        <BaseButton
          variant="quiet"
          :disabled="configuration.tabs.length >= 32"
          @click="$emit('add')"
        >
          + Add
        </BaseButton>
      </div>
      <ol class="configuration-editor__tabs">
        <li v-for="(tab, index) in configuration.tabs" :key="tab.id">
          <label class="configuration-editor__label" :for="`name-${tab.id}`">
            Tab {{ index + 1 }}
          </label>
          <input
            :id="`name-${tab.id}`"
            v-model="tab.name"
            maxlength="16"
            required
          />
          <div class="configuration-editor__actions">
            <BaseButton
              variant="quiet"
              :disabled="index === 0"
              :aria-label="`Move ${tab.name || 'tab'} earlier`"
              @click="$emit('move', tab.id, -1)"
            >
              <BaseIcon name="arrowUp" />
            </BaseButton>
            <BaseButton
              variant="quiet"
              :disabled="index === configuration.tabs.length - 1"
              :aria-label="`Move ${tab.name || 'tab'} later`"
              @click="$emit('move', tab.id, 1)"
            >
              <BaseIcon name="arrowDown" />
            </BaseButton>
            <BaseButton
              variant="quiet"
              :disabled="configuration.tabs.length === 1"
              :aria-label="`Delete ${tab.name || 'tab'}`"
              @click="$emit('remove', tab.id)"
            >
              <BaseIcon name="close" />
            </BaseButton>
          </div>
        </li>
      </ol>
      <p v-if="configuration.tabs.length === 1">Keep at least one tab.</p>
      <p v-if="!canSave" role="status">
        <template
          v-if="Object.values(configuration.theme ?? {}).every(isHexColor)"
        >
          Use a title and unique tab names of 1–16 characters. Choose another
          name instead of “api” or “assets”.
        </template>
        <template v-else>Check the hex colors in Theme.</template>
      </p>
    </fieldset>
    <ThemeSettings
      v-else-if="activePanel === 'Theme'"
      :theme="configuration.theme"
      :saved-theme="savedTheme"
      :busy="busy"
      :transparency="configuration.widgetTransparency"
      @update:theme="updateTheme"
      @update:transparency="updateGlobalTransparency"
    />
    <BackgroundSettings
      v-else-if="activeTab"
      :key="activeTab.id"
      :tabs="configuration.tabs"
      :active-tab="activeTab"
      :busy="busy"
      @change="updateTabBackground"
      @uploading="$emit('uploading', $event)"
    />
  </aside>
</template>

<style scoped lang="scss">
.configuration-editor {
  &__close {
    position: absolute;
    top: var(--spacing-sp2);
    right: var(--spacing-sp2);
    display: grid;
    place-items: center;
  }
  &__desktop-note {
    display: none;
  }
  min-width: 0;
  padding: var(--spacing-sp4);
  border: 1px solid var(--color-border-muted);
  border-radius: var(--radius-panel);
  background: var(--color-surface);
  &__navigation {
    display: flex;
    flex-wrap: wrap;
    gap: var(--spacing-sp1);
    padding-right: 44px;
    margin-bottom: var(--spacing-sp3);
    border-bottom: 1px solid var(--color-border-muted);
    [aria-pressed="true"] {
      color: var(--color-accent);
      border-bottom-color: var(--color-accent);
      border-radius: 0;
    }
  }
  > fieldset {
    display: grid;
    gap: var(--spacing-sp3);
    min-width: 0;
    padding: 0;
    margin: 0;
    border: 0;
  }
  h2 {
    font-size: var(--type-body);
    font-weight: 400;
  }
  p {
    font-size: var(--type-small);
    color: var(--color-text-muted);
  }
  input {
    width: 100%;
    min-width: 0;
    min-height: 44px;
    padding: var(--spacing-sp2) var(--spacing-sp3);
    color: var(--color-text);
    background: transparent;
    border: 1px solid var(--color-border-muted);
    border-radius: var(--radius-control);
    &:hover {
      border-color: var(--color-border);
    }
  }
  &__tabs button {
    display: grid;
    place-items: center;
    &:enabled {
      color: var(--color-text);
    }
  }
  &__heading {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-top: var(--spacing-sp2);
  }
  &__tabs {
    display: grid;
    gap: var(--spacing-sp2);
    padding: 0;
    margin: 0;
    list-style: none;
    li {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: center;
      gap: var(--spacing-sp1);
    }
  }
  &__label {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  &__actions {
    display: flex;
    gap: var(--spacing-sp1);
    button {
      min-width: 44px;
    }
  }
}
@media (max-width: 760px) {
  .configuration-editor .configuration-editor__desktop-note {
    display: block;
    color: var(--color-warning);
  }
  .configuration-editor input {
    font-size: 1rem;
  }
}
</style>
