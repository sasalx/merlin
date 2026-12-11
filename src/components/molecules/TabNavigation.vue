<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from "vue";

import { tabPagePath } from "~shared/configuration";

const props = defineProps<{
  tabs: { id: string; name: string }[];
  activeTabId: string;
}>();
const emit = defineEmits<{ navigate: [event: MouseEvent, tabId: string] }>();

const navigation = useTemplateRef<HTMLElement>("navigation");
const track = useTemplateRef<HTMLElement>("track");
const links = useTemplateRef<HTMLAnchorElement[]>("links");
const marker = ref<{ width: string; transform: string }>();
const resizeObserver = new ResizeObserver(positionActiveTab);

function positionActiveTab(): void {
  const viewport = navigation.value;
  const selected = links.value?.find((link) => link.ariaCurrent === "page");

  if (!viewport || !selected) {
    return;
  }

  const start = selected.offsetLeft;
  const width = selected.offsetWidth;
  const end = start + width;

  marker.value = { width: `${width}px`, transform: `translateX(${start}px)` };
  if (start < viewport.scrollLeft) {
    viewport.scrollLeft = start;
  } else if (end > viewport.scrollLeft + viewport.clientWidth) {
    viewport.scrollLeft = end - viewport.clientWidth;
  }
}

watch(
  () => [props.activeTabId, props.tabs.map((tab) => tab.name)],
  positionActiveTab,
  { flush: "post" },
);
onMounted(() => {
  positionActiveTab();
  if (navigation.value && track.value) {
    resizeObserver.observe(navigation.value);
    resizeObserver.observe(track.value);
  }
});
onBeforeUnmount(() => resizeObserver.disconnect());
</script>

<template>
  <nav ref="navigation" class="tab-navigation" aria-label="Tabs">
    <div ref="track" class="tab-navigation__track">
      <span
        v-if="marker"
        class="tab-navigation__marker"
        :style="marker"
        aria-hidden="true"
      />
      <a
        v-for="tab in tabs"
        :key="tab.id"
        ref="links"
        :href="tabPagePath(tab.name)"
        :aria-current="activeTabId === tab.id ? 'page' : undefined"
        @click="emit('navigate', $event, tab.id)"
      >
        {{ tab.name || "Unnamed tab" }}
      </a>
    </div>
  </nav>
</template>

<style scoped lang="scss">
.tab-navigation {
  --tab-height: 44px;
  display: flex;
  flex: 1;
  align-self: stretch;
  min-width: 0;
  margin-bottom: -1px;
  overflow-x: auto;
  scrollbar-width: none;

  &__track {
    position: relative;
    display: flex;
    flex: 1 0 auto;
    align-items: flex-end;
    gap: var(--spacing-sp2);
  }
  &__marker {
    position: absolute;
    inset: auto auto 0 0;
    height: var(--tab-height);
    border: 1px solid var(--color-border-muted);
    border-bottom-color: var(--color-background);
    border-radius: var(--radius-control) var(--radius-control) 0 0;
    background: var(--color-background);
    transition:
      transform var(--motion-quick) ease,
      width var(--motion-quick) ease;
    pointer-events: none;
  }
  a {
    position: relative;
    display: grid;
    place-items: center;
    min-width: 44px;
    height: var(--tab-height);
    padding-inline: var(--spacing-sp3);
    color: var(--color-text-muted);
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;
    transition: color var(--motion-quick) ease;
    &:hover,
    &[aria-current="page"] {
      color: var(--color-text);
    }
    &:focus-visible {
      outline-offset: -4px;
      border-radius: var(--radius-control) var(--radius-control) 0 0;
    }
  }
}
@media (prefers-reduced-motion: reduce) {
  .tab-navigation__marker,
  .tab-navigation a {
    transition: none;
  }
}
</style>
