<script setup lang="ts">
import { onMounted, ref } from "vue";

import BaseButton from "~/components/atoms/BaseButton.vue";

import { parseHistoryUrl } from "../../shared/history.ts";
import {
  type ExtensionSettings,
  homepagePermissionPattern,
  readExtensionSettings,
} from "./settings.ts";

const homepageUrl = ref("");
const useAsNewTab = ref(false);
const busy = ref(true);
const message = ref("");
let savedSettings: ExtensionSettings | undefined;

onMounted(async () => {
  try {
    savedSettings = readExtensionSettings(
      await browser.storage.local.get(["homepageUrl", "useAsNewTab"]),
    );
    homepageUrl.value = savedSettings?.homepageUrl ?? "";
    useAsNewTab.value = savedSettings?.useAsNewTab ?? false;
  } catch {
    message.value = "Could not load settings. Reload this page to try again.";
  } finally {
    busy.value = false;
  }
});

async function saveExtensionSettings(): Promise<void> {
  const url = parseHistoryUrl(homepageUrl.value.trim());

  if (!url) {
    message.value =
      "Enter an HTTP or HTTPS URL of up to 120 characters without credentials.";
    return;
  }
  busy.value = true;
  message.value = "";
  try {
    const originPattern = homepagePermissionPattern(url.href);
    // This must be the first awaited API call so Firefox sees the Save gesture.
    const granted = await browser.permissions.request({
      origins: [originPattern],
    });

    if (!granted) {
      message.value = "Access was not granted. Settings were not saved.";
      return;
    }

    const settings: ExtensionSettings = {
      homepageUrl: url.href,
      useAsNewTab: useAsNewTab.value,
    };

    await browser.storage.local.set(settings);
    if (
      savedSettings &&
      homepagePermissionPattern(savedSettings.homepageUrl) !== originPattern
    ) {
      await browser.permissions.remove({
        origins: [homepagePermissionPattern(savedSettings.homepageUrl)],
      });
    }
    await browser.runtime.sendMessage({ type: "configure" });
    savedSettings = settings;
    homepageUrl.value = settings.homepageUrl;
    message.value =
      "Saved. Reload your homepage to enable history suggestions.";
  } catch {
    message.value = "Could not save settings. Try again.";
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <main class="extension-settings">
    <h1>Merlin</h1>
    <form @submit.prevent="saveExtensionSettings">
      <label for="homepage-url">Homepage URL</label>
      <input
        id="homepage-url"
        v-model="homepageUrl"
        type="url"
        maxlength="120"
        placeholder="https://homepage.example/"
        required
        :disabled="busy"
      />
      <label class="extension-settings__toggle">
        <input v-model="useAsNewTab" type="checkbox" :disabled="busy" />
        Use as new tab page
      </label>
      <BaseButton type="submit" :busy="busy">Save</BaseButton>
      <p v-if="message" role="status">{{ message }}</p>
    </form>
    <p class="extension-settings__note">History suggestions stay in Firefox.</p>
  </main>
</template>

<style scoped lang="scss">
.extension-settings {
  max-width: 560px;
  margin: var(--spacing-sp8) auto;
  padding: var(--spacing-sp6);
  h1 {
    font-size: 1.25rem;
    margin-bottom: var(--spacing-sp6);
  }
  form {
    display: grid;
    gap: var(--spacing-sp4);
  }
  input[type="url"] {
    width: 100%;
    padding: var(--spacing-sp3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-control);
    background: var(--color-surface);
    color: var(--color-text);
    font: inherit;
  }
  &__toggle {
    display: flex;
    align-items: center;
    gap: var(--spacing-sp2);
    min-height: 44px;
  }
  &__note {
    margin-top: var(--spacing-sp6);
    color: var(--color-text-muted);
  }
  button {
    justify-self: start;
  }
}
</style>
