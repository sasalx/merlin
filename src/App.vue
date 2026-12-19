<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from "vue";

import BaseButton from "~/components/atoms/BaseButton.vue";
import BaseIcon from "~/components/atoms/BaseIcon.vue";
import BaseNotification from "~/components/molecules/BaseNotification.vue";
import ConfigurationEditor from "~/components/molecules/ConfigurationEditor.vue";
import TabNavigation from "~/components/molecules/TabNavigation.vue";
import WidgetHost from "~/components/organisms/WidgetHost.vue";

import { useConfiguration } from "~/composables/useConfiguration";
import { provideSearchFocusScope } from "~/composables/useSearchFocus";
import { backgroundImagePath } from "~shared/backgrounds";
import type { Widget } from "~shared/configuration";
import { isHexColor, themeColors } from "~shared/theme";

const {
  configuration,
  savedTheme,
  draft,
  editing,
  activeTabId,
  activeTab,
  activeTabLayout,
  busy,
  initialLoadComplete,
  message,
  savedNotificationVisible,
  warning,
  warningNotificationVisible,
  canSave,
  startEditingConfiguration,
  cancelConfigurationChanges,
  addTab,
  removeTab,
  moveTab,
  reloadConfiguration,
  saveConfigurationChanges,
  navigateToTab,
  updateTabLayout,
  addWidget,
  updateWidgetSettings,
  removeWidget,
} = useConfiguration();

const appearanceStyle = computed(() => {
  const style: Record<string, string> = {
    "--widget-transparency": `${configuration.value?.widgetTransparency ?? 0}%`,
  };

  for (const color of themeColors) {
    const value = configuration.value?.theme?.[color];

    if (isHexColor(value)) {
      style[`--color-${color}`] = value;
    }
  }
  return style;
});

const DashboardGrid = defineAsyncComponent(
  () => import("~/components/organisms/DashboardGrid.vue"),
);
const WidgetDialog = defineAsyncComponent(
  () => import("~/components/organisms/WidgetDialog.vue"),
);
const widgetDialog = ref<{ widget?: Widget }>();
const settingsOpen = ref(false);
const previewing = ref(false);
const canEditWidgets = computed(
  () => editing.value && !previewing.value && !busy.value,
);
const uploadingBackground = ref(false);
const tabBackgroundStyle = computed(() => {
  const backgroundId = activeTab.value?.backgroundId;

  return backgroundId
    ? {
        "--tab-background-image": `url("${backgroundImagePath(backgroundId)}")`,
      }
    : undefined;
});
const notification = computed(() => {
  if (message.value) {
    return { kind: "message", text: message.value } as const;
  }
  if (warning.value && warningNotificationVisible.value) {
    return { kind: "warning", text: warning.value } as const;
  }
  if (savedNotificationVisible.value) {
    return { kind: "saved", text: "Saved." } as const;
  }
  return null;
});

function dismissConfigurationNotification(): void {
  switch (notification.value?.kind) {
    case "saved":
      savedNotificationVisible.value = false;
      break;
    case "warning":
      warningNotificationVisible.value = false;
      break;
    case "message":
      message.value = null;
  }
}

function openWidgetLibrary(): void {
  message.value = null;
  widgetDialog.value = {};
}

function openWidgetSettings(widget: Widget): void {
  message.value = null;
  widgetDialog.value = { widget };
}

function applyWidgetSettings(settings: Widget): void {
  const applied = widgetDialog.value?.widget
    ? updateWidgetSettings(settings)
    : addWidget(settings);

  if (applied) {
    widgetDialog.value = undefined;
  } else if (!message.value) {
    message.value =
      "Could not apply widget settings. Check available space and try again.";
  }
}

function openHomepageSettings(): void {
  settingsOpen.value = true;
  previewing.value = false;
}

function closeHomepageSettings(): void {
  settingsOpen.value = false;
}

function previewHomepage(): void {
  settingsOpen.value = false;
  previewing.value = true;
}

const { handleSearchShortcut } = provideSearchFocusScope();

watch([editing, activeTabId], () => {
  widgetDialog.value = undefined;
});
watch(editing, () => {
  settingsOpen.value = false;
  previewing.value = false;
});
</script>

<template>
  <Teleport to="head">
    <title>{{ configuration?.title || "Merlin" }}</title>
  </Teleport>
  <div
    v-if="initialLoadComplete"
    class="homepage"
    :class="{ 'homepage--background': tabBackgroundStyle }"
    :style="[appearanceStyle, tabBackgroundStyle]"
  >
    <a class="skip-link" href="#main">Skip to content</a>
    <div class="shell" @keydown="handleSearchShortcut">
      <header class="shell__header">
        <a
          class="shell__home"
          href="/"
          :aria-label="configuration?.title || 'Merlin'"
          @click="
            previewing &&
            navigateToTab($event, configuration?.tabs[0]?.id ?? activeTabId)
          "
        >
          <img src="/merlin-logo.svg" width="32" height="32" alt="" />
          <span>{{ configuration?.title || "Merlin" }}</span>
        </a>
        <TabNavigation
          v-if="configuration"
          :tabs="configuration.tabs"
          :active-tab-id="activeTabId"
          @navigate="navigateToTab"
        />
        <div
          v-if="editing"
          class="shell__actions"
          :class="{ 'shell__actions--preview': previewing }"
        >
          <BaseButton
            v-if="!previewing"
            variant="quiet"
            :disabled="busy"
            @click="openWidgetLibrary"
          >
            + Add widget
          </BaseButton>
          <BaseButton
            variant="quiet"
            :disabled="busy"
            :aria-expanded="settingsOpen"
            :aria-controls="settingsOpen ? 'homepage-settings' : undefined"
            @click="openHomepageSettings"
          >
            {{ previewing ? "Back to settings" : "Settings" }}
          </BaseButton>
          <template v-if="!settingsOpen">
            <BaseButton
              :busy="busy"
              :disabled="!canSave || uploadingBackground"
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
          </template>
        </div>
        <BaseButton
          v-else-if="!busy && !notification && (warning || !configuration)"
          variant="quiet"
          @click="reloadConfiguration"
        >
          Reload
        </BaseButton>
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
        <BaseNotification
          v-if="notification && !settingsOpen"
          :key="notification.kind"
          class="configuration-message"
          :message="notification.text"
          @dismiss="dismissConfigurationNotification"
        >
          <template v-if="!editing && notification.kind !== 'saved'" #default>
            <BaseButton
              variant="quiet"
              :busy="busy"
              @click="reloadConfiguration"
            >
              Reload
            </BaseButton>
          </template>
        </BaseNotification>
        <div :key="activeTabId" class="dashboard-page" :inert="previewing">
          <DashboardGrid
            v-if="activeTabLayout.length"
            :layout="activeTabLayout"
            :editable="canEditWidgets"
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
                  :editable="canEditWidgets"
                  @edit="openWidgetSettings(widget)"
                  @remove="removeWidget(widget.id)"
                />
              </template>
            </template>
          </DashboardGrid>
        </div>
      </main>
      <ConfigurationEditor
        v-if="draft"
        id="homepage-settings"
        v-model="draft"
        :open="settingsOpen"
        :saved-theme="savedTheme"
        :active-tab-id="activeTabId"
        :busy="busy"
        :can-save="canSave"
        :uploading="uploadingBackground"
        :error="message"
        @close="closeHomepageSettings"
        @preview="previewHomepage"
        @save="saveConfigurationChanges"
        @cancel="cancelConfigurationChanges"
        @add="addTab"
        @remove="removeTab"
        @move="moveTab"
        @uploading="uploadingBackground = $event"
      />
      <WidgetDialog
        v-if="widgetDialog"
        :initial-widget="widgetDialog.widget"
        :global-transparency="configuration?.widgetTransparency ?? 0"
        :error="message"
        @close="widgetDialog = undefined"
        @confirm="applyWidgetSettings"
      />
    </div>
  </div>
</template>

<style scoped lang="scss">
.homepage {
  min-height: 100svh;
  color: var(--color-text);
  background: var(--color-background);
  font-family: var(--type-sans);
  --background-wash: color-mix(
    in srgb,
    var(--color-background) 40%,
    transparent
  );
  &--background {
    background-image:
      linear-gradient(var(--background-wash), var(--background-wash)),
      var(--tab-background-image);
    background-position: center;
    background-size: cover;
    background-attachment: fixed;
  }
}
.shell {
  width: 85%;
  min-height: 100svh;
  margin-inline: auto;
  padding-top: var(--spacing-sp3);

  &__header {
    display: flex;
    align-items: center;
    gap: var(--spacing-sp4);
    min-height: 64px;
    padding-inline: var(--spacing-sp4);
    border: 1px solid var(--color-border-muted);
    border-radius: var(--radius-control);
    background: var(--color-surface);
  }
  &__home {
    display: flex;
    align-items: center;
    flex: 0 1 auto;
    gap: var(--spacing-sp2);
    min-height: 44px;
    min-width: 0;
    max-width: 42%;
    color: var(--color-text);
    font-size: var(--type-brand);
    font-weight: 650;
    text-decoration: none;
    img {
      display: block;
      flex: none;
      filter: drop-shadow(
        0 0 8px color-mix(in srgb, var(--color-accent) 50%, transparent)
      );
    }
    span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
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
.dashboard-page {
  min-width: 0;
}
@media (prefers-reduced-motion: no-preference) {
  .dashboard-page {
    animation: page-enter var(--motion-quick) ease-out;
  }
}
@keyframes page-enter {
  from {
    opacity: 0.65;
    transform: translateY(var(--spacing-sp1));
  }
}
.configuration-message {
  position: fixed;
  left: 50%;
  bottom: var(--spacing-sp4);
  transform: translateX(-50%);
  z-index: 12;
  width: max-content;
  max-width: calc(100% - var(--spacing-sp8));
}
@media (max-width: 760px) {
  .shell {
    --edit-toolbar-height: 64px;
    width: calc(100% - var(--spacing-sp4));
    &__header {
      flex-wrap: wrap;
      gap: var(--spacing-sp3);
      padding-inline: var(--spacing-sp3);
    }
  }
  .shell__actions {
    position: fixed;
    inset: auto var(--spacing-sp2) var(--spacing-sp2);
    z-index: 11;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--spacing-sp1);
    min-height: var(--edit-toolbar-height);
    padding-inline: var(--spacing-sp1);
    border: 1px solid var(--color-border-muted);
    border-radius: var(--radius-control);
    background: var(--color-surface);

    &--preview {
      grid-template-columns: 2fr 1fr 1fr;
    }

    > button {
      min-width: 0;
      padding-inline: var(--spacing-sp1);
    }
  }
  .shell:has(.shell__actions) .configuration-message {
    bottom: calc(var(--edit-toolbar-height) + var(--spacing-sp4));
  }
}
</style>
