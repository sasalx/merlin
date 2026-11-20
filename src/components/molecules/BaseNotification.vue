<script setup lang="ts">
defineProps<{ message: string }>();

const emit = defineEmits<{ dismiss: [] }>();
</script>

<template>
  <div class="base-notification" role="status">
    <button
      class="base-notification__dismiss"
      type="button"
      :aria-label="`${message} Dismiss notification`"
      @click="emit('dismiss')"
    >
      {{ message }}
    </button>
    <div v-if="$slots.default" class="base-notification__actions">
      <slot />
    </div>
    <span
      class="base-notification__progress"
      aria-hidden="true"
      @animationend="emit('dismiss')"
    />
  </div>
</template>

<style scoped lang="scss">
.base-notification {
  position: relative;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  border: 1px solid var(--color-border-muted);
  border-radius: var(--radius-control);
  background: var(--color-surface);
  color: var(--color-text-muted);
  font-size: var(--type-small);

  &__dismiss {
    flex: 1;
    min-width: 0;
    padding: var(--spacing-sp2) var(--spacing-sp4);
    border: 0;
    border-radius: inherit;
    background: transparent;
    color: inherit;
    text-align: start;
    overflow-wrap: anywhere;
    cursor: pointer;
  }

  &__actions {
    padding-inline-end: var(--spacing-sp2);
  }

  &__progress {
    position: absolute;
    inset: auto var(--radius-control) 0;
    height: 2px;
    background: var(--color-accent);
    pointer-events: none;
    transform-origin: left;
    animation: notification-countdown 3s linear forwards;

    @media (prefers-reduced-motion: reduce) {
      visibility: hidden;
    }
  }

  &:hover &__progress,
  &:focus-within &__progress {
    animation-play-state: paused;
  }
}

@keyframes notification-countdown {
  to {
    transform: scaleX(0);
  }
}
</style>
