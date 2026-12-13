<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  onBeforeUnmount,
  onMounted,
  ref,
} from "vue";

import { gridCellHeight } from "~/utils/gridLayout";

import type { GridLayout } from "~shared/configuration";

const props = defineProps<{
  layout: GridLayout;
  editable: boolean;
}>();
const emit = defineEmits<{ change: [layout: GridLayout] }>();
const DesktopGrid = defineAsyncComponent(
  () => import("~/components/organisms/DesktopGrid.vue"),
);
const narrowViewport = window.matchMedia("(max-width: 760px)");
const isNarrowScreen = ref(narrowViewport.matches);
const stackedLayout = computed(() =>
  [...props.layout].sort(
    (first, second) => first.y - second.y || first.x - second.x,
  ),
);

function updateViewport(event: MediaQueryListEvent): void {
  isNarrowScreen.value = event.matches;
}

onMounted(() => narrowViewport.addEventListener("change", updateViewport));
onBeforeUnmount(() =>
  narrowViewport.removeEventListener("change", updateViewport),
);
</script>

<template>
  <div v-if="isNarrowScreen" class="dashboard-stack" aria-label="Page layout">
    <div
      v-for="item in stackedLayout"
      :key="item.id"
      class="dashboard-stack__item"
      :style="{ '--widget-max-height': `${item.h * gridCellHeight}px` }"
    >
      <slot :item="item" />
    </div>
  </div>
  <DesktopGrid
    v-else
    :layout="layout"
    :editable="editable"
    @change="emit('change', $event)"
  >
    <template #default="{ item }"><slot :item="item" /></template>
  </DesktopGrid>
</template>

<style scoped lang="scss">
.dashboard-stack {
  display: flex;
  flex-direction: column;
  gap: var(--spacing-sp4);
  min-width: 0;
  &__item {
    min-width: 0;
    overflow: auto;
  }
}
</style>
