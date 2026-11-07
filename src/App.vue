<script setup lang="ts">
import { defineAsyncComponent, ref, watch } from "vue";

import BaseButton from "~/components/atoms/BaseButton.vue";
import BaseIcon from "~/components/atoms/BaseIcon.vue";
import ConfigurationEditor from "~/components/molecules/ConfigurationEditor.vue";
import WidgetHost from "~/components/organisms/WidgetHost.vue";

import { useConfiguration } from "~/composables/useConfiguration";
import { provideSearchFocusScope } from "~/composables/useSearchFocus";
import type { SearchWidget } from "~shared/configuration";

const {
  configuration,
  draft,
  editing,
  activeTabId,
  activeTab,
  activeTabLayout,
  busy,
  message,
  warning,
  canSave,
  startEditingConfiguration,
  cancelConfigurationChanges,
  addTab,
  removeTab,
  moveTab,
  reloadConfiguration,
  saveConfigurationChanges,
  getTabPath,
  navigateToTab,
  updateTabLayout,
  addSearchWidget,
  updateWidgetSettings,
  removeWidget,
} = useConfiguration();

const DashboardGrid = defineAsyncComponent(
  () => import("~/components/organisms/DashboardGrid.vue"),
);
const WidgetDialog = defineAsyncComponent(
  () => import("~/components/organisms/WidgetDialog.vue"),
);
const widgetDialog = ref<{ widget?: SearchWidget }>();
const settingsPanelOpen = ref(true);

function openWidgetLibrary(): void {
  message.value = null;
  widgetDialog.value = {};
}

function openWidgetSettings(widget: SearchWidget): void {
  message.value = null;
  widgetDialog.value = { widget };
}

function applyWidgetSettings(settings: SearchWidget): void {
  const applied = widgetDialog.value?.widget
    ? updateWidgetSettings(settings)
    : addSearchWidget(settings);

  if (applied) {
    widgetDialog.value = undefined;
  } else if (!message.value) {
    message.value =
      "Could not apply widget settings. Check available space and try again.";
  }
}

const { handleSearchShortcut } = provideSearchFocusScope();

watch([editing, activeTabId], () => {
  widgetDialog.value = undefined;
  settingsPanelOpen.value = true;
});
</script>

<template>
  <Teleport to="head">
    <title>{{ configuration?.title || "Merlin" }}</title>
  </Teleport>
  <a class="skip-link" href="#main">Skip to content</a>
  <div class="shell" @keydown="handleSearchShortcut">
    <header class="shell__header">
      <a
        class="shell__home"
        href="/"
        :aria-label="configuration?.title || 'Merlin'"
      >
        <img src="/merlin-logo.svg" width="28" height="28" alt="" />
      </a>
      <nav v-if="configuration" class="tab-navigation" aria-label="Tabs">
        <a
          v-for="tab in configuration.tabs"
          :key="tab.id"
          :href="getTabPath(tab.id)"
          :aria-current="activeTabId === tab.id ? 'page' : undefined"
          @click="navigateToTab($event, tab.id)"
        >
          {{ tab.name || "Unnamed tab" }}
        </a>
      </nav>
      <div v-if="editing" class="shell__actions">
        <BaseButton variant="quiet" :disabled="busy" @click="openWidgetLibrary">
          + Add widget
        </BaseButton>
        <BaseButton
          variant="quiet"
          :disabled="busy"
          :aria-expanded="settingsPanelOpen"
          aria-controls="page-tab-settings"
          @click="settingsPanelOpen = !settingsPanelOpen"
        >
          Page / tabs
        </BaseButton>
        <BaseButton
          :busy="busy"
          :disabled="!canSave"
          @click="saveConfigurationChanges"
        >
          Save
        </BaseButton>
        <BaseButton
          variant="quiet"
          :disabled="busy"
          @click="cancelConfigurationChanges"
        >
          Cancel
        </BaseButton>
      </div>
      <BaseButton
        v-else
        variant="quiet"
        class="shell__edit"
        aria-label="Edit homepage"
        title="Edit homepage"
        :disabled="busy || !configuration || !!warning"
        @click="startEditingConfiguration"
      >
        <BaseIcon name="edit" />
      </BaseButton>
    </header>
    <main id="main" class="shell__main" tabindex="-1">
      <div
        v-if="warning || message"
        class="configuration-message"
        role="status"
      >
        <p>{{ message || warning }}</p>
        <BaseButton
          v-if="!editing && (warning || message !== 'Saved.')"
          variant="quiet"
          :busy="busy"
          @click="reloadConfiguration"
        >
          Reload
        </BaseButton>
      </div>
      <div class="workspace">
        <DashboardGrid
          v-if="activeTabLayout.length"
          :key="activeTabId"
          :layout="activeTabLayout"
          :editable="editing && !busy"
          @change="updateTabLayout"
        >
          <template #default="{ item }">
            <template
              v-for="widget in activeTab?.widgets?.filter(
                (candidate) => candidate.id === item.id,
              ) ?? []"
              :key="widget.id"
            >
              <WidgetHost
                :widget-type="widget.type"
                :title="widget.title"
                :settings="widget"
                :editable="editing && !busy"
                @edit="openWidgetSettings(widget)"
                @remove="removeWidget(widget.id)"
              />
            </template>
          </template>
        </DashboardGrid>
        <div v-else class="empty-page" />
        <ConfigurationEditor
          v-if="draft && settingsPanelOpen"
          id="page-tab-settings"
          v-model="draft"
          :busy="busy"
          :can-save="canSave"
          @close="settingsPanelOpen = false"
          @add="addTab"
          @remove="removeTab"
          @move="moveTab"
        />
      </div>
    </main>
    <WidgetDialog
      v-if="widgetDialog"
      :initial-widget="widgetDialog.widget"
      :error="message"
      @close="widgetDialog = undefined"
      @confirm="applyWidgetSettings"
    />
  </div>
</template>

<style scoped lang="scss">
.shell {
  width: 85%;
  min-height: 100svh;
  margin-inline: auto;
  padding-top: var(--spacing-sp3);

  &__header {
    display: flex;
    align-items: center;
    gap: var(--spacing-sp6);
    min-height: 48px;
    padding-inline: var(--spacing-sp4);
    border: 1px solid var(--color-border-muted);
    border-radius: var(--radius-control);
    background: var(--color-surface);
  }
  &__home {
    display: flex;
    align-items: center;
    flex: 0 0 auto;
    min-height: 44px;
    padding-right: var(--spacing-sp4);
    border-right: 1px solid var(--color-border-muted);
    img {
      display: block;
    }
  }
  &__edit {
    display: grid;
    place-items: center;
    flex-shrink: 0;
  }
  &__actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--spacing-sp2);
  }
  &__main {
    padding-block: var(--spacing-sp6);
  }
}
.tab-navigation {
  display: flex;
  align-self: stretch;
  flex: 1;
  gap: var(--spacing-sp6);
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: thin;
  a {
    display: flex;
    align-items: center;
    min-height: 44px;
    color: var(--color-text-muted);
    min-width: 44px;
    justify-content: center;
    text-decoration: none;
    flex-shrink: 0;
    padding-inline: 0;
    border: 0;
    border-bottom: 2px solid transparent;
    border-radius: 0;
    white-space: nowrap;
    &:focus-visible {
      outline-offset: -4px;
    }
  }
  [aria-current="page"] {
    color: var(--color-text);
    border-bottom-color: var(--color-accent);
  }
}
.workspace {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  gap: var(--spacing-sp6);
}
.configuration-editor {
  position: fixed;
  top: 80px;
  right: var(--spacing-sp4);
  z-index: 10;
  width: min(360px, calc(100% - var(--spacing-sp8)));
  max-height: calc(100svh - 80px - var(--spacing-sp4));
  overflow-y: auto;
  overscroll-behavior: contain;
}
.configuration-message {
  position: fixed;
  left: 50%;
  bottom: var(--spacing-sp4);
  transform: translateX(-50%);
  z-index: 12;
  width: max-content;
  max-width: calc(100% - var(--spacing-sp8));
  padding: var(--spacing-sp2) var(--spacing-sp4);
  border: 1px solid var(--color-border-muted);
  border-radius: var(--radius-control);
  background: var(--color-surface);
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--spacing-sp3);
  color: var(--color-text-muted);
  font-size: var(--type-small);
  overflow-wrap: anywhere;
}
.empty-page {
  min-height: 1px;
}
@media (max-width: 760px) {
  .shell {
    width: calc(100% - var(--spacing-sp4));
    &__header {
      flex-wrap: wrap;
      gap: var(--spacing-sp3);
      padding-inline: var(--spacing-sp3);
    }
  }
  .shell__actions {
    width: 100%;
    border-top: 1px solid var(--color-border-muted);
  }
  .tab-navigation {
    gap: var(--spacing-sp4);
  }
  .configuration-editor {
    top: auto;
    right: var(--spacing-sp2);
    bottom: var(--spacing-sp2);
    width: calc(100% - var(--spacing-sp4));
    max-height: 65svh;
  }
}
</style>
