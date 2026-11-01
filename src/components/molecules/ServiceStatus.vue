<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";

import BaseButton from "~/components/atoms/BaseButton.vue";

import { checkHealth } from "~/api/health";

const state = ref<"checking" | "ready" | "unavailable">("checking");
let activeRequest: AbortController | undefined;

async function refresh(): Promise<void> {
  const request = new AbortController();
  activeRequest?.abort();
  activeRequest = request;
  state.value = "checking";
  const timeout = setTimeout(() => request.abort(), 5000);
  try {
    await checkHealth(request.signal);
    if (activeRequest === request) state.value = "ready";
  } catch {
    if (activeRequest === request) state.value = "unavailable";
  } finally {
    clearTimeout(timeout);
  }
}

onMounted(refresh);
onBeforeUnmount(() => {
  activeRequest?.abort();
  activeRequest = undefined;
});
</script>

<template>
  <section class="service-status" aria-label="Server connection">
    <p class="service-status__message" role="status" aria-live="polite">
      <span
        class="service-status__dot"
        :class="`service-status__dot--${state}`"
        aria-hidden="true"
      />
      <span v-if="state === 'checking'">Checking connection…</span>
      <span v-else-if="state === 'ready'">Server connected</span>
      <span v-else>Server unavailable. Try again.</span>
    </p>
    <BaseButton :busy="state === 'checking'" @click="refresh">
      Check connection
    </BaseButton>
  </section>
</template>

<style scoped lang="scss">
.service-status {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--spacing-sp4);
  padding-top: var(--spacing-sp6);
  border-top: 1px solid var(--color-border);
  &__message {
    display: flex;
    align-items: center;
    gap: var(--spacing-sp3);
  }
  &__dot {
    width: var(--spacing-sp2);
    height: var(--spacing-sp2);
    flex: 0 0 auto;
    border-radius: 50%;
    background: var(--color-text-muted);
    &--ready {
      background: var(--color-accent);
    }
    &--unavailable {
      background: var(--color-danger);
    }
  }
}
</style>
