<script setup lang="ts">
import { defineAsyncComponent } from "vue";

import BaseButton from "~/components/atoms/BaseButton.vue";
import BaseIcon from "~/components/atoms/BaseIcon.vue";
import ConfigurationEditor from "~/components/molecules/ConfigurationEditor.vue";

import { useConfiguration } from "~/composables/useConfiguration";

const {
  configuration,
  draft,
  editing,
  activeTabId,
  activeTab,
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
} = useConfiguration();

const DashboardGrid = defineAsyncComponent(
  () => import("~/components/organisms/DashboardGrid.vue"),
);
// TODO: Remove this dev-only loader and query flag once real widgets cover grid testing.
const GridFixtures = import.meta.env.DEV
  ? defineAsyncComponent(() => import("~/dev/GridFixtures.vue"))
  : undefined;
const showGridFixtures =
  import.meta.env.DEV &&
  new URLSearchParams(window.location.search).has("grid-fixtures");
// TODO: Remove this development-only lifecycle scenario after real-widget verification.
const WidgetFixtures = import.meta.env.DEV
  ? defineAsyncComponent(() => import("~/dev/WidgetFixtures.vue"))
  : undefined;
const showWidgetFixtures =
  import.meta.env.DEV &&
  new URLSearchParams(window.location.search).has("widget-fixtures");
</script>

<template>
  <a class="skip-link" href="#main">Skip to content</a>
  <div class="shell">
    <header class="shell__header">
      <a
        class="shell__home"
        href="/"
        :aria-label="configuration?.title || 'Merlin'"
      >
        <img src="/merlin-logo.svg" width="28" height="28" alt="" />
      </a>
      <nav v-if="configuration" class="tab-navigation" aria-label="Tabs">
        <!-- TODO: Remove fixture query propagation when GridFixtures is retired. -->
        <a
          v-for="tab in configuration.tabs"
          :key="tab.id"
          :href="
            getTabPath(tab.id) +
            (showGridFixtures
              ? '?grid-fixtures=1'
              : showWidgetFixtures
                ? '?widget-fixtures=1'
                : '')
          "
          :aria-current="activeTabId === tab.id ? 'page' : undefined"
          @click="navigateToTab($event, tab.id)"
        >
          {{ tab.name || "Unnamed tab" }}
        </a>
      </nav>
      <span v-if="editing" class="shell__editing">Editing</span>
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
        <!-- TODO: Remove this dev-only branch when real widgets replace the fixture cards. -->
        <WidgetFixtures
          v-if="showWidgetFixtures && WidgetFixtures"
          :key="activeTabId"
          :primary-tab="activeTabId === configuration?.tabs[0]?.id"
          :editable="editing && !busy"
        />
        <GridFixtures
          v-else-if="showGridFixtures && GridFixtures"
          :key="activeTabId"
          :layout="activeTab?.layout ?? []"
          :editable="editing && !busy"
          @change="updateTabLayout"
        />
        <DashboardGrid
          v-else-if="activeTab?.layout?.length"
          :key="activeTabId"
          :layout="activeTab.layout"
          :editable="editing && !busy"
          @change="updateTabLayout"
        />
        <div v-else class="empty-page" />
        <ConfigurationEditor
          v-if="draft"
          v-model="draft"
          :busy="busy"
          :can-save="canSave"
          @save="saveConfigurationChanges"
          @cancel="cancelConfigurationChanges"
          @add="addTab"
          @remove="removeTab"
          @move="moveTab"
        />
      </div>
    </main>
  </div>
</template>

<style scoped lang="scss">
.shell {
  width: min(100% - var(--spacing-sp8), 1600px);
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
  &__editing {
    color: var(--color-accent);
    font-size: var(--type-small);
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
      gap: var(--spacing-sp3);
      padding-inline: var(--spacing-sp3);
    }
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
