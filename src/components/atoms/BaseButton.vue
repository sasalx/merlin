<script setup lang="ts">
withDefaults(defineProps<{ busy?: boolean; disabled?: boolean }>(), {
  busy: false,
  disabled: false,
});
</script>

<template>
  <button
    class="base-button"
    type="button"
    :disabled="disabled || busy"
    :aria-busy="busy"
  >
    <slot />
  </button>
</template>

<style scoped lang="scss">
.base-button {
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
}
</style>
