<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";

import BaseButton from "~/components/atoms/BaseButton.vue";
import ServiceStatus from "~/components/molecules/ServiceStatus.vue";

import { loadConfiguration } from "~/api/configuration";

const title = ref("Merlin");
const warning = ref<string | null>(null);
const loading = ref(false);
let activeRequest: AbortController | undefined;

async function refreshConfiguration(): Promise<void> {
  activeRequest?.abort();
  const request = new AbortController();
  activeRequest = request;
  loading.value = true;
  const timeout = setTimeout(() => request.abort(), 5000);
  try {
    const result = await loadConfiguration(request.signal);
    if (activeRequest !== request) return;
    title.value = result.configuration.title;
    document.title = result.configuration.title;
    warning.value = result.warning;
  } catch {
    if (activeRequest === request)
      warning.value = "Configuration unavailable. Try again.";
  } finally {
    clearTimeout(timeout);
    if (activeRequest === request) loading.value = false;
  }
}

onMounted(refreshConfiguration);
onBeforeUnmount(() => {
  activeRequest?.abort();
  activeRequest = undefined;
});
</script>

<template>
  <a class="skip-link" href="#main">Skip to content</a>
  <div class="shell">
    <header class="shell__header">
      <a class="shell__home" href="/">
        <img src="/merlin-logo.svg" width="64" height="64" alt="" />
        {{ title }}
      </a>
    </header>
    <main id="main" class="shell__main" tabindex="-1">
      <div v-if="warning" class="configuration-warning" role="status">
        <p>{{ warning }}</p>
        <BaseButton :busy="loading" @click="refreshConfiguration">
          Reload configuration
        </BaseButton>
      </div>
      <section class="status-panel" aria-labelledby="status-title">
        <h1 id="status-title">Server status</h1>
        <ServiceStatus />
      </section>
    </main>
  </div>
</template>

<style scoped lang="scss">
.shell {
  width: min(100% - var(--spacing-sp8), 1120px);
  min-height: 100svh;
  margin-inline: auto;

  &__header {
    padding-block: var(--spacing-sp6);
    border-bottom: 1px solid var(--color-border);
  }

  &__home {
    display: inline-flex;
    align-items: center;
    gap: var(--spacing-sp3);
    min-height: 44px;
    color: var(--color-text);
    font-weight: 650;
    text-decoration: none;
    overflow-wrap: anywhere;
  }

  &__main {
    padding-block: var(--spacing-sp8);
  }
}

.configuration-warning {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--spacing-sp4);
  margin-bottom: var(--spacing-sp6);
  color: var(--color-danger);
}

.status-panel {
  width: min(100%, 720px);

  h1 {
    margin-bottom: var(--spacing-sp4);
    font-size: var(--type-body);
    font-weight: 600;
  }
}
</style>
