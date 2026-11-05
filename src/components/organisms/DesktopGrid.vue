<script setup lang="ts">
import { GridStack } from "gridstack";
import { onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from "vue";

import { gridCellHeight, hasMatchingGridLayout } from "~/utils/gridLayout";

import "gridstack/dist/gridstack.css";
import {
  gridColumns,
  type GridLayout,
  maximumGridRows,
} from "~shared/configuration";

const props = defineProps<{ layout: GridLayout; editable: boolean }>();
const emit = defineEmits<{ change: [layout: GridLayout] }>();
const container = ref<HTMLElement>();
const gridItems = useTemplateRef<HTMLElement[]>("gridItems");
let grid: GridStack | undefined;
let synchronizingLayout = false;

function publishGridLayout(): void {
  if (!grid || !props.editable || synchronizingLayout) {
    return;
  }

  const layout = grid.engine.nodes.map((node) => ({
    id: node.id ?? "",
    x: node.x ?? 0,
    y: node.y ?? 0,
    w: node.w ?? 1,
    h: node.h ?? 1,
  }));

  emit("change", layout);
}

onMounted(() => {
  if (!container.value) {
    return;
  }
  grid =
    GridStack.init(
      {
        column: gridColumns,
        mode: "float",
        cellHeight: gridCellHeight,
        margin: getComputedStyle(container.value)
          .getPropertyValue("--spacing-sp2")
          .trim(),
        minRow: 4,
        maxRow: maximumGridRows,
        animate: false,
        staticGrid: !props.editable,
        alwaysShowResizeHandle: true,
        handle: ".grid-item-handle",
      },
      container.value,
    ) ?? undefined;
  grid?.on("change", publishGridLayout);
});

watch(
  () => props.editable,
  (editable) => {
    grid?.setStatic(!editable);
    if (editable) {
      for (const element of gridItems.value ?? []) {
        grid?.refreshDragHandles(element);
      }
    }
  },
  { flush: "post" },
);

watch(
  () => props.layout,
  (layout) => {
    if (!grid || hasMatchingGridLayout(grid.engine.nodes, layout)) {
      return;
    }
    synchronizingLayout = true;
    grid.batchUpdate();
    try {
      const itemIds = new Set(layout.map((item) => item.id));

      for (const node of [...grid.engine.nodes]) {
        if (!itemIds.has(node.id ?? "") && node.el) {
          grid.removeWidget(node.el, false, false);
        }
      }

      const registeredElements = new Set(
        grid.engine.nodes.map((node) => node.el),
      );

      for (const element of gridItems.value ?? []) {
        if (!registeredElements.has(element)) {
          grid.makeWidget(element);
        }
      }
      grid.load(
        layout.map((item) => ({ ...item })),
        false,
      );
    } finally {
      grid.batchUpdate(false);
      synchronizingLayout = false;
    }
  },
  { deep: true, flush: "post" },
);

onBeforeUnmount(() => {
  grid?.off("change");
  grid?.destroy(false);
  grid = undefined;
});
</script>

<template>
  <div
    ref="container"
    class="grid-stack"
    :class="{ 'dashboard-grid--editable': editable }"
    aria-label="Page layout"
  >
    <div
      v-for="item in layout"
      ref="gridItems"
      :key="item.id"
      class="grid-stack-item"
      :gs-id="item.id"
      :gs-x="item.x"
      :gs-y="item.y"
      :gs-w="item.w"
      :gs-h="item.h"
    >
      <div class="grid-stack-item-content">
        <slot :item="item" />
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.grid-stack {
  min-width: 0;
}
.grid-stack-item-content {
  overflow: auto;
}
.dashboard-grid--editable :deep(.grid-item-handle) {
  cursor: move;
}
:deep(.ui-resizable-se) {
  background-image: none;
  &::after {
    content: "";
    position: absolute;
    right: 4px;
    bottom: 4px;
    width: 8px;
    height: 8px;
    border-right: 2px solid var(--color-accent);
    border-bottom: 2px solid var(--color-accent);
  }
}
.grid-stack-placeholder :deep(.placeholder-content) {
  border: 1px dashed var(--color-accent);
  border-radius: var(--radius-panel);
  background: var(--color-surface-raised);
}
</style>
