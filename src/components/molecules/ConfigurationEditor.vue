<script setup lang="ts">
import BaseButton from "~/components/atoms/BaseButton.vue";
import BaseIcon from "~/components/atoms/BaseIcon.vue";

import type { Configuration } from "~shared/configuration";

const configuration = defineModel<Configuration>({ required: true });

defineProps<{ busy: boolean; canSave: boolean }>();
defineEmits<{
  save: [];
  cancel: [];
  add: [];
  addWidget: [];
  remove: [tabId: string];
  move: [tabId: string, direction: -1 | 1];
}>();
</script>

<template>
  <form class="configuration-editor" @submit.prevent="$emit('save')">
    <fieldset :disabled="busy">
      <legend>Page settings</legend>
      <p class="configuration-editor__desktop-note">
        Arrange cards on a wider screen.
      </p>
      <label for="homepage-title">Page title</label>
      <input
        id="homepage-title"
        v-model="configuration.title"
        maxlength="16"
        required
      />
      <div class="configuration-editor__heading">
        <h2>Tabs</h2>
        <BaseButton
          variant="quiet"
          :disabled="configuration.tabs.length >= 32"
          @click="$emit('add')"
        >
          + Add
        </BaseButton>
      </div>
      <ol class="configuration-editor__tabs">
        <li v-for="(tab, index) in configuration.tabs" :key="tab.id">
          <label class="configuration-editor__label" :for="`name-${tab.id}`">
            Tab {{ index + 1 }}
          </label>
          <input
            :id="`name-${tab.id}`"
            v-model="tab.name"
            maxlength="16"
            required
          />
          <div class="configuration-editor__actions">
            <BaseButton
              variant="quiet"
              :disabled="index === 0"
              :aria-label="`Move ${tab.name || 'tab'} earlier`"
              @click="$emit('move', tab.id, -1)"
            >
              <BaseIcon name="arrowUp" />
            </BaseButton>
            <BaseButton
              variant="quiet"
              :disabled="index === configuration.tabs.length - 1"
              :aria-label="`Move ${tab.name || 'tab'} later`"
              @click="$emit('move', tab.id, 1)"
            >
              <BaseIcon name="arrowDown" />
            </BaseButton>
            <BaseButton
              variant="quiet"
              :disabled="configuration.tabs.length === 1"
              :aria-label="`Delete ${tab.name || 'tab'}`"
              @click="$emit('remove', tab.id)"
            >
              <BaseIcon name="close" />
            </BaseButton>
          </div>
        </li>
      </ol>
      <p v-if="configuration.tabs.length === 1">Keep at least one tab.</p>
      <BaseButton variant="quiet" @click="$emit('addWidget')">
        + Add search widget
      </BaseButton>
      <slot />
      <p v-if="!canSave" role="status">
        Use a page title and distinct tab names of 1–16 characters with letters
        or numbers. Names must produce different URLs; “api” and “assets” are
        reserved. Check widget settings and available grid space too.
      </p>
      <div class="configuration-editor__actions">
        <BaseButton type="submit" :busy="busy" :disabled="!canSave">
          Save
        </BaseButton>
        <BaseButton variant="quiet" @click="$emit('cancel')">Cancel</BaseButton>
      </div>
    </fieldset>
  </form>
</template>

<style scoped lang="scss">
.configuration-editor {
  &__desktop-note {
    display: none;
  }
  min-width: 0;
  padding: var(--spacing-sp4);
  border: 1px solid var(--color-border-muted);
  border-radius: var(--radius-panel);
  background: var(--color-surface);
  fieldset {
    display: grid;
    gap: var(--spacing-sp3);
    min-width: 0;
    padding: 0;
    margin: 0;
    border: 0;
  }
  legend {
    width: 100%;
    margin-bottom: var(--spacing-sp4);
    padding: 0;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--color-text-muted);
  }
  h2 {
    font-size: var(--type-body);
    font-weight: 400;
  }
  p {
    font-size: var(--type-small);
    color: var(--color-text-muted);
  }
  input {
    width: 100%;
    min-width: 0;
    min-height: 44px;
    padding: var(--spacing-sp2) var(--spacing-sp3);
    color: var(--color-text);
    background: transparent;
    border: 1px solid var(--color-border-muted);
    border-radius: var(--radius-control);
    &:hover {
      border-color: var(--color-border);
    }
  }
  &__tabs button {
    display: grid;
    place-items: center;
    &:enabled {
      color: var(--color-text);
    }
  }
  &__heading {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-top: var(--spacing-sp2);
  }
  &__tabs {
    display: grid;
    gap: var(--spacing-sp2);
    padding: 0;
    margin: 0;
    list-style: none;
    li {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: center;
      gap: var(--spacing-sp1);
    }
  }
  &__label {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  &__actions {
    display: flex;
    gap: var(--spacing-sp1);
    button {
      min-width: 44px;
    }
  }
  fieldset > &__actions {
    margin-top: var(--spacing-sp3);
    padding-top: var(--spacing-sp4);
    border-top: 1px solid var(--color-border-muted);
  }
}
@media (max-width: 760px) {
  .configuration-editor .configuration-editor__desktop-note {
    display: block;
    color: var(--color-warning);
  }
  .configuration-editor input {
    font-size: 1rem;
  }
}
</style>
