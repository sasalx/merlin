<script setup lang="ts">
import ServiceStatus from "~/components/molecules/ServiceStatus.vue";
</script>

<template>
  <a class="skip-link" href="#main">Skip to content</a>
  <div class="shell">
    <header class="shell__header">
      <a class="shell__home" href="/">
        <img src="/merlin-logo.svg" width="64" height="64" alt="" />
        Merlin
      </a>
    </header>
    <main id="main" class="shell__main" tabindex="-1">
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
  }

  &__main {
    padding-block: var(--spacing-sp8);
  }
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
