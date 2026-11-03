<script setup lang="ts">
withDefaults(
  defineProps<{
    busy?: boolean;
    disabled?: boolean;
    type?: "button" | "submit" | "reset";
    variant?: "default" | "quiet";
  }>(),
  {
    busy: false,
    disabled: false,
    type: "button",
    variant: "default",
  },
);
</script>

<template>
  <button
    class="base-button"
    :class="{ 'base-button--quiet': variant === 'quiet' }"
    :type="type"
    :disabled="disabled || busy"
    :aria-busy="busy"
  >
    <slot />
  </button>
</template>

<style scoped lang="scss">
.base-button {
  min-width: 44px;
  min-height: 44px;
  padding: var(--spacing-sp2) var(--spacing-sp4);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-control);
  color: var(--color-text);
  background: var(--color-surface-raised);
  cursor: pointer;
  &:hover:enabled {
    border-color: var(--color-accent);
  }
  &:disabled {
    color: var(--color-text-muted);
    cursor: default;
  }
  &--quiet {
    padding: var(--spacing-sp2);
    border-color: transparent;
    color: var(--color-text-muted);
    background: transparent;
    &:hover:enabled {
      color: var(--color-text);
      border-color: transparent;
    }
    &:disabled {
      opacity: 0.45;
    }
  }
}
</style>
