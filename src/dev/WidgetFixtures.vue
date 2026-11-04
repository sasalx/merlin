<script setup lang="ts">
// TODO: Remove this development-only scenario when real widgets cover lifecycle tests.
import { computed, ref } from "vue";

import BaseButton from "~/components/atoms/BaseButton.vue";
import DashboardGrid from "~/components/organisms/DashboardGrid.vue";
import WidgetHost from "~/components/organisms/WidgetHost.vue";

import type { GridLayout } from "~shared/configuration";

const props = defineProps<{ primaryTab: boolean; editable: boolean }>();
const fixtures = ref(
  props.primaryTab
    ? [
        {
          id: "fast",
          widgetType: "fixture-fast",
          title: "Fast",
          x: 0,
          y: 0,
          w: 4,
          h: 2,
        },
        {
          id: "slow",
          widgetType: "fixture-slow",
          title: "Slow",
          x: 4,
          y: 0,
          w: 4,
          h: 2,
        },
        {
          id: "failure",
          widgetType: "fixture-failure",
          title: "Failure",
          x: 8,
          y: 0,
          w: 4,
          h: 2,
        },
        {
          id: "offscreen",
          widgetType: "fixture-offscreen",
          title: "Offscreen",
          x: 0,
          y: 20,
          w: 4,
          h: 2,
        },
        {
          id: "render-error",
          widgetType: "fixture-render-error",
          title: "Render error",
          x: 0,
          y: 3,
          w: 4,
          h: 2,
        },
      ]
    : [
        {
          id: "inactive",
          widgetType: "fixture-inactive",
          title: "Inactive",
          x: 0,
          y: 0,
          w: 4,
          h: 2,
        },
      ],
);
const layout = computed(() =>
  fixtures.value.map((item) => ({
    id: item.id,
    x: item.x,
    y: item.y,
    w: item.w,
    h: item.h,
  })),
);
let nextFixtureId = 1;

function addFixture(): void {
  const id = `extra-${nextFixtureId++}`;

  fixtures.value.push({
    id,
    widgetType: "fixture-fast",
    title: "Added",
    x: 4,
    y: 20 + nextFixtureId * 2,
    w: 4,
    h: 2,
  });
}

function editFixture(widgetId: string): void {
  const fixture = fixtures.value.find((item) => item.id === widgetId);

  if (fixture) {
    fixture.widgetType = "fixture-fast";
    fixture.title = "Changed";
  }
}

function removeFixture(widgetId: string): void {
  fixtures.value = fixtures.value.filter((item) => item.id !== widgetId);
}

function updateFixtureLayout(updated: GridLayout): void {
  for (const position of updated) {
    const fixture = fixtures.value.find((item) => item.id === position.id);

    if (fixture) {
      Object.assign(fixture, position);
    }
  }
}
</script>

<template>
  <div class="widget-fixtures">
    <BaseButton
      v-if="editable"
      class="widget-fixtures__add"
      @click="addFixture"
    >
      Add fixture
    </BaseButton>
    <DashboardGrid
      :layout="layout"
      :editable="editable"
      @change="updateFixtureLayout"
    >
      <template #default="{ item }">
        <WidgetHost
          :widget-type="
            fixtures.find((fixture) => fixture.id === item.id)?.widgetType ?? ''
          "
          :title="
            fixtures.find((fixture) => fixture.id === item.id)?.title ??
            'Widget'
          "
          :editable="editable"
          @edit="editFixture(item.id)"
          @remove="removeFixture(item.id)"
        />
      </template>
    </DashboardGrid>
  </div>
</template>

<style scoped lang="scss">
.widget-fixtures {
  min-width: 0;
}
.widget-fixtures__add {
  position: fixed;
  left: var(--spacing-sp4);
  bottom: var(--spacing-sp4);
  z-index: 11;
}
</style>
