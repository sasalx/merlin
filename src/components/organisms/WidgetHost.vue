<script setup lang="ts">
import { onErrorCaptured, useTemplateRef } from "vue";

import BaseButton from "~/components/atoms/BaseButton.vue";
import BaseIcon from "~/components/atoms/BaseIcon.vue";

import { useWidget } from "~/composables/useWidget";
import { widgetRegistry } from "~/widgets/registry";
import type { Widget } from "~shared/configuration";

const props = withDefaults(
  defineProps<{
    widgetType: string;
    title: string;
    settings: Widget;
    preview?: boolean;
    active?: boolean;
    editable?: boolean;
  }>(),
  { active: true, editable: false, preview: false },
);

defineEmits<{ edit: []; remove: [] }>();

const container = useTemplateRef<HTMLElement>("widgetContainer");
const { state, component, data, reloadWidget, reportWidgetError } = useWidget(
  () =>
    Object.hasOwn(widgetRegistry, props.widgetType)
      ? widgetRegistry[props.widgetType]
      : undefined,
  () => props.active,
  container,
);

onErrorCaptured(() => {
  reportWidgetError();
  return false;
});
</script>

<template>
  <section
    ref="widgetContainer"
    class="widget-host"
    :aria-label="title"
    :aria-busy="state === 'loading'"
  >
    <header
      v-show="editable || settings.showTitle !== false"
      class="widget-host__header grid-item-handle"
      :class="{ 'widget-host__header--overlay': settings.showTitle === false }"
    >
      <h2 v-show="settings.showTitle !== false">{{ title }}</h2>
      <div v-if="editable" class="widget-host__actions">
        <BaseButton
          variant="quiet"
          :aria-label="`Edit ${title}`"
          @click="$emit('edit')"
        >
          <BaseIcon name="edit" />
        </BaseButton>
        <BaseButton
          variant="quiet"
          :aria-label="`Remove ${title}`"
          @click="$emit('remove')"
        >
          <BaseIcon name="close" />
        </BaseButton>
      </div>
    </header>
    <div class="widget-host__body">
      <p v-if="state === 'loading'" role="status">Loading…</p>
      <div v-else-if="state === 'error'" role="status">
        <p>Unable to load widget.</p>
        <BaseButton variant="quiet" @click="reloadWidget">Retry</BaseButton>
      </div>
      <component
        :is="component"
        v-else-if="state === 'ready' && component"
        :data="data"
        :settings="settings"
        :editable="editable"
        :preview="preview"
      />
    </div>
  </section>
</template>

<style scoped lang="scss">
.widget-host {
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-width: 0;
  border: 1px solid var(--color-border-muted);
  border-radius: var(--radius-panel);
  background: var(--color-surface);
  &__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 44px;
    padding-inline: var(--spacing-sp3);
    border-bottom: 1px solid var(--color-border-muted);
  }
  &__header--overlay {
    position: absolute;
    inset: 0 0 auto;
    z-index: 1;
    border-bottom: 0;
  }
  h2 {
    min-width: 0;
    overflow-wrap: anywhere;
    font-size: var(--type-body);
    font-weight: 650;
    color: var(--color-text);
  }
  &__actions {
    margin-left: auto;
    display: flex;
    flex-shrink: 0;
  }
  &__body {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: var(--spacing-sp3);
    scrollbar-width: thin;
    scrollbar-color: var(--color-border) var(--color-surface);
  }
}
</style>
