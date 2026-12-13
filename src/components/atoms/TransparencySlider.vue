<script setup lang="ts">
import { useId } from "vue";

const transparency = defineModel<number | undefined>({ required: true });

defineProps<{ inheritedValue?: number }>();

const sliderId = useId();

function updateTransparency(event: Event): void {
  transparency.value = (event.target as HTMLInputElement).valueAsNumber;
}
</script>

<template>
  <div class="transparency-slider">
    <label
      v-if="inheritedValue !== undefined"
      class="transparency-slider__toggle"
    >
      <input
        type="checkbox"
        :checked="transparency === undefined"
        @change="
          transparency = ($event.target as HTMLInputElement).checked
            ? undefined
            : inheritedValue
        "
      />
      Use global transparency setting
    </label>
    <template v-if="inheritedValue === undefined || transparency !== undefined">
      <div class="transparency-slider__label">
        <label :for="sliderId">Widget transparency</label>
        <output :for="sliderId">{{ transparency ?? 0 }}%</output>
      </div>
      <input
        :id="sliderId"
        class="transparency-slider__range"
        type="range"
        min="0"
        max="100"
        :value="transparency ?? 0"
        @input="updateTransparency"
      />
    </template>
  </div>
</template>

<style scoped lang="scss">
.transparency-slider {
  display: grid;
  gap: var(--spacing-sp2);
  min-width: 0;

  &__toggle,
  &__label {
    display: flex;
    align-items: center;
    gap: var(--spacing-sp2);
  }
  &__label {
    justify-content: space-between;
  }
  &__range {
    width: 100%;
    accent-color: var(--color-accent);
  }
}
</style>
