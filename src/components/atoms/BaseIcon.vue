<script setup lang="ts">
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CornerDownLeft,
  GripVertical,
  Pencil,
  Rss,
  Search,
  X,
} from "@lucide/vue";

const icons = {
  edit: Pencil,
  arrowUp: ArrowUp,
  arrowLeft: ArrowLeft,
  arrowDown: ArrowDown,
  close: X,
  search: Search,
  enter: CornerDownLeft,
  rss: Rss,
  grip: GripVertical,
} as const;

withDefaults(
  defineProps<{
    name: keyof typeof icons;
    size?: number;
    strokeWidth?: number;
  }>(),
  { size: 18, strokeWidth: 2 },
);
</script>

<template>
  <component
    :is="icons[name]"
    class="base-icon"
    :size="size"
    :stroke-width="strokeWidth"
    aria-hidden="true"
    focusable="false"
  />
</template>

<style scoped>
.base-icon {
  display: block;
  flex-shrink: 0;
}
</style>
