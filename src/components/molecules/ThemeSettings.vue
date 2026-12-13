<script setup lang="ts">
import { computed, onMounted, ref, useTemplateRef } from "vue";

import BaseButton from "~/components/atoms/BaseButton.vue";
import TransparencySlider from "~/components/atoms/TransparencySlider.vue";

import { themePresets } from "~/styles/themePresets";
import {
  isHexColor,
  type Theme,
  type ThemeColor,
  themeColorLabels,
  themeColors,
} from "~shared/theme";

const transparency = defineModel<number | undefined>("transparency", {
  required: true,
});
const props = defineProps<{
  theme: Theme | undefined;
  savedTheme: Theme | undefined;
  busy: boolean;
}>();
const emit = defineEmits<{ "update:theme": [theme: Theme | undefined] }>();
const editor = useTemplateRef("editor");
const defaults = ref<Theme>({});
const hasInvalidColors = computed(() => themeColors.some(isInvalidThemeColor));
const canResetTheme = computed(() =>
  themeColors.some(
    (color) => props.theme?.[color] !== props.savedTheme?.[color],
  ),
);
const selectedPreset = computed(
  () =>
    themePresets.find(({ colors }) =>
      themeColors.every((color) => colors[color] === props.theme?.[color]),
    )?.name ?? "",
);

onMounted(() => {
  if (!editor.value) {
    return;
  }

  const styles = getComputedStyle(editor.value);

  for (const color of themeColors) {
    defaults.value[color] = styles
      .getPropertyValue(`--default-color-${color}`)
      .trim();
  }
});

function updateThemeColor(color: ThemeColor, event: Event): void {
  const value = (event.target as HTMLInputElement).value;
  const theme = { ...props.theme };

  if (value) {
    theme[color] = value;
  } else {
    delete theme[color];
  }
  emit("update:theme", Object.keys(theme).length ? theme : undefined);
}

function resetTheme(): void {
  emit("update:theme", props.savedTheme && { ...props.savedTheme });
}

function selectThemePreset(event: Event): void {
  const name = (event.target as HTMLSelectElement).value;
  const preset = themePresets.find((preset) => preset.name === name);

  if (preset) {
    emit("update:theme", { ...preset.colors });
  }
}

function isInvalidThemeColor(color: ThemeColor): boolean {
  const value = props.theme?.[color];

  return value !== undefined && !isHexColor(value);
}

function getPickerColor(color: ThemeColor): string | undefined {
  const value = props.theme?.[color];

  return isHexColor(value) ? value : defaults.value[color];
}
</script>

<template>
  <fieldset ref="editor" class="theme-settings" :disabled="busy">
    <legend class="theme-settings__legend">Theme colors</legend>
    <div class="theme-settings__header">
      <p
        id="theme-color-format"
        aria-live="polite"
        :class="{ 'theme-settings__error': hasInvalidColors }"
      >
        {{
          hasInvalidColors
            ? "Enter a color in #RRGGBB format."
            : "Use #RRGGBB or clear to use the default."
        }}
      </p>
      <BaseButton
        variant="quiet"
        :disabled="!canResetTheme"
        @click="resetTheme"
      >
        Reset
      </BaseButton>
    </div>
    <div class="theme-settings__preset">
      <label for="theme-preset">Preset</label>
      <select
        id="theme-preset"
        :value="selectedPreset"
        @change="selectThemePreset"
      >
        <option value="" disabled>Choose a preset</option>
        <option
          v-for="preset in themePresets"
          :key="preset.name"
          :value="preset.name"
        >
          {{ preset.name }}
        </option>
      </select>
    </div>
    <TransparencySlider v-model="transparency" />
    <div
      v-for="color in themeColors"
      :key="color"
      class="theme-settings__color"
    >
      <label :for="`theme-${color}`">{{ themeColorLabels[color] }}</label>
      <input
        type="color"
        :aria-label="`Pick ${themeColorLabels[color].toLowerCase()} color`"
        :value="getPickerColor(color)"
        @input="updateThemeColor(color, $event)"
      />
      <input
        :id="`theme-${color}`"
        type="text"
        :value="theme?.[color] ?? ''"
        :placeholder="defaults[color]"
        :aria-invalid="isInvalidThemeColor(color) || undefined"
        aria-describedby="theme-color-format"
        autocomplete="off"
        spellcheck="false"
        @input="updateThemeColor(color, $event)"
      />
    </div>
  </fieldset>
</template>

<style scoped lang="scss">
.theme-settings {
  display: grid;
  gap: var(--spacing-sp1);
  min-width: 0;
  padding: 0;
  margin: 0;
  border: 0;

  &__legend {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  &__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--spacing-sp2);
    margin-bottom: var(--spacing-sp1);
    p {
      color: var(--color-text-muted);
    }
  }
  &__color {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 44px minmax(9ch, 100px);
    align-items: center;
    gap: var(--spacing-sp2);
  }
  &__preset {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: var(--spacing-sp2);
    margin-bottom: var(--spacing-sp3);
  }
  input,
  select {
    min-width: 0;
    width: 100%;
    min-height: 44px;
    padding: var(--spacing-sp1);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-control);
    background: transparent;
    color: var(--color-text);
    &::placeholder {
      color: var(--color-text-muted);
      opacity: 1;
    }
    &[type="color"]:enabled {
      cursor: pointer;
    }
    &[aria-invalid="true"] {
      border-color: var(--color-danger);
      color: var(--color-danger);
    }
  }
  select {
    font: inherit;
    background: var(--color-surface);
  }
  &__header &__error {
    color: var(--color-danger);
  }
}
@media (max-width: 760px) {
  input[type="text"],
  select {
    font-size: 1rem;
  }
}
</style>
