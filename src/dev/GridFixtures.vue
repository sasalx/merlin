<script setup lang="ts">
// TODO: Delete this dev-only component once real widgets cover drag/resize tests.
import BaseButton from "~/components/atoms/BaseButton.vue";
import DashboardGrid from "~/components/organisms/DashboardGrid.vue";

import type { GridLayout } from "~shared/configuration";

defineProps<{ layout: GridLayout; editable: boolean }>();

const emit = defineEmits<{ change: [layout: GridLayout] }>();

function loadGridFixtures(): void {
  emit("change", [
    { id: "large", x: 0, y: 0, w: 2, h: 2 },
    { id: "small", x: 2, y: 1, w: 1, h: 1 },
  ]);
}
</script>

<template>
  <section class="grid-fixtures">
    <BaseButton v-if="editable" @click="loadGridFixtures">
      Load grid fixtures
    </BaseButton>
    <DashboardGrid
      v-if="layout.length"
      :key="layout.map((item) => item.id).join(',')"
      :layout="layout"
      :editable="editable"
      @change="emit('change', $event)"
    >
      <template #default="{ item }">
        <div class="grid-fixture">
          <strong class="grid-item-handle">
            {{ item.id === "large" ? "Large" : "Small" }}
          </strong>
          <span>{{ item.x }}, {{ item.y }} · {{ item.w }} × {{ item.h }}</span>
        </div>
      </template>
    </DashboardGrid>
  </section>
</template>

<style scoped lang="scss">
.grid-fixtures {
  min-width: 0;
}
.grid-fixtures > button {
  position: fixed;
  left: var(--spacing-sp4);
  bottom: var(--spacing-sp4);
  z-index: 11;
}
@media (max-width: 760px) {
  .grid-fixtures > button {
    top: 72px;
    bottom: auto;
    right: var(--spacing-sp4);
    left: auto;
  }
}
.grid-fixture {
  display: flex;
  flex-direction: column;
  height: 100%;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-panel);
  background: var(--color-surface-raised);
  overflow: hidden;
  strong,
  span {
    padding: var(--spacing-sp2);
    overflow-wrap: anywhere;
  }
  strong {
    font-weight: 400;
  }
  span {
    color: var(--color-text-muted);
  }
}
</style>
