<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";

import BaseButton from "~/components/atoms/BaseButton.vue";

import { uploadBackgroundImage } from "~/api/backgrounds";
import {
  backgroundImageTypes,
  maximumBackgroundUploadBytes,
} from "~shared/backgrounds";
import type { Configuration } from "~shared/configuration";

const props = defineProps<{
  tabs: Configuration["tabs"];
  activeTab: Configuration["tabs"][number];
  busy: boolean;
}>();
const emit = defineEmits<{
  change: [backgroundId: string | undefined];
  uploading: [isUploading: boolean];
}>();
const pending = ref(false);
const error = ref("");
let upload: AbortController | undefined;

const availableBackgrounds = computed(() => {
  const choices = new Map<string, string>();

  for (const tab of props.tabs) {
    if (
      tab.id !== props.activeTab.id &&
      tab.backgroundId &&
      !choices.has(tab.backgroundId)
    ) {
      choices.set(tab.backgroundId, tab.name || "Unnamed tab");
    }
  }
  return choices;
});
const selectedBackground = computed(() => {
  const id = props.activeTab.backgroundId;

  return id && availableBackgrounds.value.has(id) ? id : "";
});

async function chooseBackgroundImage(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];

  input.value = "";
  if (!file || pending.value) {
    return;
  }
  if (file.size > maximumBackgroundUploadBytes) {
    error.value = "Choose an image no larger than 8 MB.";
    return;
  }

  const request = new AbortController();

  upload = request;
  error.value = "";
  pending.value = true;
  emit("uploading", true);
  try {
    const id = await uploadBackgroundImage(file, request.signal);

    if (!request.signal.aborted) {
      emit("change", id);
    }
  } catch (reason) {
    if (!request.signal.aborted) {
      error.value =
        reason instanceof Error
          ? reason.message
          : "Could not upload the background.";
    }
  } finally {
    if (!request.signal.aborted) {
      upload = undefined;
      pending.value = false;
      emit("uploading", false);
    }
  }
}

function selectTabBackground(event: Event): void {
  const id = (event.target as HTMLSelectElement).value;

  if (availableBackgrounds.value.has(id)) {
    error.value = "";
    emit("change", id);
  }
}

function removeTabBackground(): void {
  error.value = "";
  emit("change", undefined);
}

onBeforeUnmount(() => {
  if (upload) {
    upload.abort();
    emit("uploading", false);
  }
});
</script>

<template>
  <fieldset class="background-settings" :disabled="busy || pending">
    <legend>Background for {{ activeTab.name || "Unnamed tab" }}</legend>
    <label for="background-image">
      {{ activeTab.backgroundId ? "Replace image" : "Upload image" }}
    </label>
    <input
      id="background-image"
      type="file"
      :accept="backgroundImageTypes.join(',')"
      @change="chooseBackgroundImage"
    />
    <p v-if="pending" role="status">Preparing image…</p>
    <p v-if="error" class="background-settings__error" role="alert">
      {{ error }}
    </p>
    <template v-if="availableBackgrounds.size">
      <label for="background-from-tab">Use an image from another tab</label>
      <select
        id="background-from-tab"
        :value="selectedBackground"
        @change="selectTabBackground"
      >
        <option value="" disabled>Choose a tab</option>
        <option
          v-for="[id, name] in availableBackgrounds"
          :key="id"
          :value="id"
        >
          {{ name }}
        </option>
      </select>
    </template>
    <BaseButton
      v-if="activeTab.backgroundId"
      variant="quiet"
      @click="removeTabBackground"
    >
      Remove background
    </BaseButton>
  </fieldset>
</template>

<style scoped lang="scss">
.background-settings {
  display: grid;
  gap: var(--spacing-sp2);
  min-inline-size: 0;
  margin: 0;
  padding: 0;
  border: 0;
  legend {
    max-width: 100%;
    margin-bottom: var(--spacing-sp3);
    overflow-wrap: anywhere;
    font-weight: 650;
  }
  select,
  input {
    width: 100%;
    min-width: 0;
    min-height: 44px;
    padding: var(--spacing-sp2);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-control);
    background: var(--color-surface);
    color: var(--color-text);
    font: inherit;
  }
  &__error {
    color: var(--color-danger);
  }
}
</style>
