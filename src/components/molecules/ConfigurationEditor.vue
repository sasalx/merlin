<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from "vue";

import BaseButton from "~/components/atoms/BaseButton.vue";
import BaseIcon from "~/components/atoms/BaseIcon.vue";
import BackgroundSettings from "~/components/molecules/BackgroundSettings.vue";
import ThemeSettings from "~/components/molecules/ThemeSettings.vue";

import type { Configuration } from "~shared/configuration";
import { isHexColor, type Theme } from "~shared/theme";

const configuration = defineModel<Configuration>({ required: true });
const panels = ["Pages & tabs", "Appearance", "Background"] as const;
const activePanel = ref<(typeof panels)[number]>("Pages & tabs");
const dialog = useTemplateRef<HTMLDialogElement>("settingsDialog");
const content = useTemplateRef<HTMLElement>("settingsContent");
let contentScrollTop = 0;

const props = defineProps<{
  open: boolean;
  busy: boolean;
  uploading: boolean;
  error: string | null;
  canSave: boolean;
  savedTheme: Theme | undefined;
  activeTabId: string;
}>();

defineEmits<{
  close: [];
  preview: [];
  save: [];
  cancel: [];
  add: [];
  remove: [tabId: string];
  move: [tabId: string, direction: -1 | 1];
  uploading: [isUploading: boolean];
}>();

const activeTab = computed(() =>
  configuration.value.tabs.find((tab) => tab.id === props.activeTabId),
);

watch(
  dialog,
  (element) => {
    if (element) {
      element.showModal();
      content.value?.scrollTo(0, contentScrollTop);
    }
  },
  { flush: "post" },
);

watch(
  () => props.open,
  (open) => {
    if (!open) {
      contentScrollTop = content.value?.scrollTop ?? 0;
      dialog.value?.close();
    }
  },
);

watch(activePanel, () => content.value?.scrollTo(0, 0), { flush: "post" });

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
  <dialog
    v-if="open"
    ref="settingsDialog"
    class="configuration-editor"
    aria-labelledby="homepage-settings-title"
    @cancel.prevent="!busy && $emit('close')"
    @keydown.stop
  >
    <header class="configuration-editor__header">
      <h2 id="homepage-settings-title">Settings</h2>
      <BaseButton
        variant="quiet"
        aria-label="Close homepage settings"
        :disabled="busy"
        autofocus
        @click="$emit('close')"
      >
        <BaseIcon name="close" />
      </BaseButton>
    </header>
    <nav
      class="configuration-editor__navigation"
      aria-label="Settings sections"
    >
      <BaseButton
        v-for="panel in panels"
        :key="panel"
        variant="quiet"
        :aria-current="activePanel === panel ? 'true' : undefined"
        @click="activePanel = panel"
      >
        {{ panel }}
      </BaseButton>
    </nav>
    <select
      v-model="activePanel"
      class="configuration-editor__picker"
      aria-label="Settings section"
    >
      <option v-for="panel in panels" :key="panel">{{ panel }}</option>
    </select>
    <section
      ref="settingsContent"
      class="configuration-editor__content"
      aria-labelledby="homepage-settings-section"
    >
      <h3 id="homepage-settings-section">{{ activePanel }}</h3>
      <fieldset
        v-if="activePanel === 'Pages & tabs'"
        class="configuration-editor__pages"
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
          <template v-else>Check the hex colors in Appearance.</template>
        </p>
      </fieldset>
      <ThemeSettings
        v-else-if="activePanel === 'Appearance'"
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
    </section>
    <footer class="configuration-editor__footer">
      <p v-if="error" class="configuration-editor__error" role="alert">
        {{ error }}
      </p>
      <div class="configuration-editor__footer-actions">
        <BaseButton
          variant="quiet"
          :disabled="busy || uploading"
          @click="$emit('preview')"
        >
          Preview
        </BaseButton>
        <BaseButton variant="quiet" :disabled="busy" @click="$emit('cancel')">
          Cancel
        </BaseButton>
        <BaseButton
          :busy="busy"
          :disabled="!canSave || uploading"
          @click="$emit('save')"
        >
          Save
        </BaseButton>
      </div>
    </footer>
  </dialog>
</template>

<style scoped lang="scss">
.configuration-editor {
  box-sizing: border-box;
  width: min(960px, calc(100% - var(--spacing-sp8)));
  height: min(720px, calc(100dvh - var(--spacing-sp8)));
  max-width: none;
  max-height: none;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-panel);
  color: var(--color-text);
  background: var(--color-surface);
  font: inherit;

  &[open] {
    display: grid;
    grid-template:
      "header header" auto
      "navigation content" minmax(0, 1fr)
      "footer footer" auto / 192px minmax(0, 1fr);
  }
  &::backdrop {
    background: color-mix(in srgb, var(--color-background) 78%, transparent);
  }
  &__header,
  &__footer {
    display: flex;
    align-items: center;
    padding: var(--spacing-sp2) var(--spacing-sp6);
  }
  &__header {
    grid-area: header;
    justify-content: space-between;
    border-bottom: 1px solid var(--color-border-muted);
  }
  &__footer {
    grid-area: footer;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: var(--spacing-sp2);
    border-top: 1px solid var(--color-border-muted);
  }
  &__footer-actions {
    display: flex;
    align-items: center;
    gap: var(--spacing-sp2);
  }
  &__footer &__error {
    flex: 1 1 230px;
    color: var(--color-danger);
  }
  &__desktop-note,
  &__picker {
    display: none;
  }
  &__navigation {
    grid-area: navigation;
    display: flex;
    flex-direction: column;
    gap: var(--spacing-sp1);
    padding: var(--spacing-sp4);
    border-right: 1px solid var(--color-border-muted);

    button {
      text-align: left;
    }
    [aria-current="true"] {
      color: var(--color-accent);
      border-color: var(--color-border-muted);
      background: var(--color-surface-raised);
    }
  }
  &__content {
    grid-area: content;
    min-width: 0;
    padding: var(--spacing-sp6);
    overflow: auto;
    overscroll-behavior: contain;

    > .configuration-editor__pages {
      display: grid;
      gap: var(--spacing-sp3);
      min-width: 0;
      padding: 0;
      margin: 0;
      border: 0;
    }
  }
  &__header h2,
  &__content h3 {
    font-size: var(--type-brand);
    font-weight: 650;
  }
  &__content h3 {
    margin-block: 0 var(--spacing-sp4);
  }
  &__heading h2 {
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
  .configuration-editor {
    width: calc(100% - var(--spacing-sp4));
    height: calc(100dvh - var(--spacing-sp4));

    &[open] {
      grid-template:
        "header" auto
        "picker" auto
        "content" minmax(0, 1fr)
        "footer" auto / minmax(0, 1fr);
    }
    &__navigation {
      display: none;
    }
    &__picker {
      grid-area: picker;
      display: block;
      min-width: 0;
      min-height: 44px;
      margin: var(--spacing-sp3) var(--spacing-sp4) 0;
      padding-inline: var(--spacing-sp2);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-control);
      color: var(--color-text);
      background: var(--color-surface);
      font: inherit;
    }
    &__header,
    &__footer,
    &__content {
      padding-inline: var(--spacing-sp4);
    }
    &__content {
      padding-block: var(--spacing-sp4);
    }
    &__desktop-note {
      display: block;
      color: var(--color-warning);
    }
    input {
      font-size: 1rem;
    }
  }
}
</style>
