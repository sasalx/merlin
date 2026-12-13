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
    :class="{
      'widget-host--search': widgetType === 'search',
      'widget-host--rss': widgetType === 'rss',
    }"
    :style="
      settings.transparency === undefined
        ? undefined
        : { '--widget-transparency': `${settings.transparency}%` }
    "
    :aria-label="title"
    :aria-busy="state === 'loading'"
  >
    <header
      v-show="settings.showTitle !== false"
      class="widget-host__header"
      :class="{ 'grid-item-handle': !editable }"
    >
      <h2>{{ title }}</h2>
    </header>
    <div v-if="editable" class="widget-host__actions">
      <span class="widget-host__grip grid-item-handle" :title="`Move ${title}`">
        <BaseIcon name="grip" />
      </span>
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
  background: color-mix(
    in srgb,
    transparent var(--widget-transparency, 0%),
    var(--color-surface)
  );
  &--search &__body {
    padding: var(--spacing-sp2);
  }
  &__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--spacing-sp2) var(--spacing-sp3);
    border-bottom: 1px solid var(--color-border-muted);
  }
  h2 {
    min-width: 0;
    overflow-wrap: anywhere;
    font-size: var(--type-body);
    font-weight: 650;
    color: var(--color-text);
  }
  &--rss h2 {
    font-size: var(--type-headline);
  }
  &__actions {
    position: absolute;
    inset: 0 0 auto auto;
    z-index: 1;
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    max-width: 100%;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-control);
    background: var(--color-surface-raised);
  }
  &__grip {
    display: none;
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
@media (max-width: 760px) {
  .widget-host {
    height: auto;
    max-height: var(--widget-max-height);
  }
}
@media (min-width: 761px) {
  .widget-host__grip {
    display: grid;
    width: 32px;
    flex: 0 0 auto;
    place-items: center;
  }
}
</style>
