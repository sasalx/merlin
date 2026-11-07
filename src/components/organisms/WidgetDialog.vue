<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef } from "vue";

import BaseButton from "~/components/atoms/BaseButton.vue";
import BaseIcon from "~/components/atoms/BaseIcon.vue";
import SearchWidgetSettings from "~/components/molecules/SearchWidgetSettings.vue";
import WidgetHost from "~/components/organisms/WidgetHost.vue";
import { gridCellHeight } from "~/utils/gridLayout";

import { useWidgetDraft } from "~/composables/useWidgetDraft";
import type { SearchWidget } from "~shared/configuration";

const props = defineProps<{
  initialWidget?: SearchWidget | undefined;
  error: string | null;
}>();
const emit = defineEmits<{ close: []; confirm: [settings: SearchWidget] }>();
const dialog = useTemplateRef<HTMLDialogElement>("widgetDialog");
const {
  selectedWidget,
  canApplySettings,
  selectSearchWidget,
  copyWidgetSettings,
} = useWidgetDraft(props.initialWidget);

function confirmWidgetSettings(): void {
  const settings = copyWidgetSettings();

  if (settings) {
    emit("confirm", settings);
  }
}

onMounted(() => dialog.value?.showModal());
onBeforeUnmount(() => dialog.value?.close());
</script>

<template>
  <dialog
    ref="widgetDialog"
    class="widget-dialog"
    :class="{ 'widget-dialog--library': !selectedWidget }"
    aria-labelledby="widget-dialog-title"
    @cancel.prevent="emit('close')"
    @keydown.stop
  >
    <header class="widget-dialog__header">
      <h1 id="widget-dialog-title">
        {{
          selectedWidget
            ? initialWidget
              ? "Edit widget"
              : "Configure widget"
            : "Widget library"
        }}
      </h1>
      <BaseButton
        variant="quiet"
        aria-label="Close widget dialog"
        @click="emit('close')"
      >
        <BaseIcon name="close" />
      </BaseButton>
    </header>
    <section
      v-if="!selectedWidget"
      class="widget-library"
      aria-label="Available widgets"
    >
      <div class="widget-library__intro">
        <h2>Choose a widget</h2>
        <p>Customize it before adding it to your tab.</p>
      </div>
      <div class="widget-library__grid">
        <BaseButton
          class="widget-library__card"
          variant="quiet"
          @click="selectSearchWidget"
        >
          <span class="widget-library__art" aria-hidden="true">
            <span class="widget-library__sample">
              <BaseIcon name="search" :size="20" />
              <span>Search the web</span>
              <span class="widget-library__enter">↵</span>
            </span>
          </span>
          <span class="widget-library__details">
            <span class="widget-library__heading">
              <strong>Search</strong>
              <span class="widget-library__badge">Web</span>
            </span>
            <span class="widget-library__description">
              Your preferred search engine, right on your homepage.
            </span>
            <span class="widget-library__action">
              Configure
              <BaseIcon name="arrowDown" :size="16" />
            </span>
          </span>
        </BaseButton>
      </div>
    </section>
    <div v-else class="widget-dialog__customization">
      <section class="widget-dialog__preview" aria-label="Widget preview">
        <h2>Preview</h2>
        <div class="widget-dialog__canvas">
          <div
            class="widget-dialog__card"
            :style="{
              height: `${Math.min(selectedWidget.layout.h * gridCellHeight, 480)}px`,
            }"
          >
            <WidgetHost
              :widget-type="selectedWidget.type"
              :title="selectedWidget.title"
              :settings="selectedWidget"
              preview
            />
          </div>
        </div>
      </section>
      <form
        class="widget-dialog__settings"
        @submit.prevent="confirmWidgetSettings"
      >
        <SearchWidgetSettings v-model:settings="selectedWidget" />
        <p v-if="!canApplySettings" class="widget-dialog__error" role="status">
          Use a title of 1–16 characters and a placeholder of 1–24 characters.
        </p>
        <p v-if="error" class="widget-dialog__error" role="alert">
          {{ error }}
        </p>
        <footer class="widget-dialog__actions">
          <BaseButton
            v-if="!initialWidget"
            variant="quiet"
            @click="selectedWidget = undefined"
          >
            Back
          </BaseButton>
          <BaseButton variant="quiet" @click="emit('close')">Cancel</BaseButton>
          <BaseButton type="submit" :disabled="!canApplySettings">
            {{ initialWidget ? "Apply changes" : "Add widget" }}
          </BaseButton>
        </footer>
      </form>
    </div>
  </dialog>
</template>

<style scoped lang="scss">
.widget-dialog {
  width: min(1120px, calc(100% - var(--spacing-sp8)));
  max-height: calc(100svh - var(--spacing-sp8));
  padding: 0;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-panel);
  background: var(--color-surface);
  color: var(--color-text);
  overflow: auto;
  &--library {
    width: min(760px, calc(100% - var(--spacing-sp8)));
  }
  &::backdrop {
    background: color-mix(in srgb, var(--color-background) 80%, transparent);
  }
  &__header {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--spacing-sp4);
    padding: var(--spacing-sp3) var(--spacing-sp6);
    border-bottom: 1px solid var(--color-border-muted);
    background: var(--color-surface);
    h1 {
      font-size: var(--type-body);
      font-weight: 400;
    }
  }
  &__customization {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 340px;
  }
  &__preview {
    min-width: 0;
    padding: var(--spacing-sp6);
    background: var(--color-background);
    h2 {
      color: var(--color-text-muted);
      font-size: var(--type-small);
      font-weight: 400;
    }
  }
  &__canvas {
    display: flex;
    align-items: center;
    min-height: 320px;
    padding-block: var(--spacing-sp6);
  }
  &__card {
    width: 100%;
    min-width: 0;
  }
  &__settings {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-sp4);
    padding: var(--spacing-sp6);
    border-left: 1px solid var(--color-border-muted);
  }
  &__actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: var(--spacing-sp2);
    margin-top: auto;
    padding-top: var(--spacing-sp4);
  }
  &__error {
    color: var(--color-danger);
    font-size: var(--type-small);
  }
}
.widget-library {
  padding: var(--spacing-sp6);
  &__intro {
    margin-bottom: var(--spacing-sp6);
    h2 {
      font-size: 1rem;
      font-weight: 500;
      margin-bottom: var(--spacing-sp2);
    }
    p {
      color: var(--color-text-muted);
      font-size: var(--type-small);
    }
  }
  &__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr));
    gap: var(--spacing-sp4);
  }
  &__card {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    padding: 0;
    overflow: hidden;
    text-align: left;
    border: 1px solid var(--color-border-muted);
    border-radius: var(--radius-panel);
    background: var(--color-surface);
    &:hover:enabled,
    &:focus-visible {
      border-color: var(--color-accent);
      background: var(--color-surface);
      box-shadow: 0 0 0 1px
        color-mix(in srgb, var(--color-accent) 25%, transparent);
      .widget-library__action {
        color: var(--color-text);
      }
    }
  }
  &__art {
    display: grid;
    place-items: center;
    min-height: 160px;
    padding: var(--spacing-sp6);
    border-bottom: 1px solid var(--color-border-muted);
    background:
      radial-gradient(
        ellipse at 50% 100%,
        color-mix(in srgb, var(--color-accent) 20%, transparent),
        transparent 75%
      ),
      var(--color-background);
  }
  &__sample {
    display: flex;
    align-items: center;
    gap: var(--spacing-sp3);
    width: 100%;
    padding: var(--spacing-sp3);
    border: 1px solid
      color-mix(in srgb, var(--color-accent) 45%, var(--color-border-muted));
    border-radius: var(--radius-control);
    background: var(--color-surface);
    color: var(--color-text-muted);
    font-size: var(--type-small);
    white-space: nowrap;
    > .base-icon {
      color: var(--color-accent);
    }
  }
  &__enter {
    margin-left: auto;
    color: var(--color-accent);
  }
  &__details {
    display: grid;
    gap: var(--spacing-sp3);
    padding: var(--spacing-sp4);
  }
  &__heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--spacing-sp3);
  }
  strong {
    font-size: 1rem;
    font-weight: 500;
    color: var(--color-text);
  }
  &__badge {
    padding: var(--spacing-sp1) var(--spacing-sp2);
    border-radius: var(--radius-control);
    background: color-mix(in srgb, var(--color-accent) 12%, transparent);
    color: var(--color-accent);
    font-size: var(--type-small);
  }
  &__description {
    color: var(--color-text-muted);
    font-size: var(--type-small);
    line-height: 1.6;
  }
  &__action {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--spacing-sp3);
    padding-top: var(--spacing-sp3);
    border-top: 1px solid var(--color-border-muted);
    color: var(--color-accent);
    font-size: var(--type-small);
    .base-icon {
      transform: rotate(-90deg);
    }
  }
}
@media (max-width: 760px) {
  .widget-dialog {
    width: calc(100% - var(--spacing-sp4));
    max-height: calc(100svh - var(--spacing-sp4));
    &__customization {
      grid-template-columns: minmax(0, 1fr);
    }
    &__preview,
    &__settings {
      padding: var(--spacing-sp4);
    }
    &__canvas {
      min-height: 0;
      padding-block: var(--spacing-sp4);
    }
    &__settings {
      border-left: 0;
      border-top: 1px solid var(--color-border-muted);
    }
  }
}
</style>
