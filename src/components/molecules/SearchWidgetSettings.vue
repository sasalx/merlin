<script setup lang="ts">
import { computed, ref } from "vue";

import BaseButton from "~/components/atoms/BaseButton.vue";
import BaseIcon from "~/components/atoms/BaseIcon.vue";
import TransparencySlider from "~/components/atoms/TransparencySlider.vue";

import type { SearchWidget } from "~shared/configuration";

defineProps<{ globalTransparency: number }>();

const transparency = defineModel<number | undefined>("transparency", {
  required: true,
});
const settings = defineModel<SearchWidget>("settings", { required: true });
const activePanel = ref<"general" | "engines" | "bangs">("general");
const selectedEngineId = ref<string>();
const selectedBangIndex = ref<number>();
const selectedEngine = computed(() =>
  settings.value.engines.find((engine) => engine.id === selectedEngineId.value),
);
const selectedBang = computed(() =>
  selectedBangIndex.value === undefined
    ? undefined
    : settings.value.bangs[selectedBangIndex.value],
);

function setAutocompleteUrl(value: string): void {
  if (!selectedEngine.value) {
    return;
  }
  if (value) {
    selectedEngine.value.suggestionUrlTemplate = value;
  } else {
    delete selectedEngine.value.suggestionUrlTemplate;
  }
}

function addSearchEngine(): void {
  const engines = settings.value.engines;

  if (engines.length >= 16) {
    return;
  }

  let suffix = 1;

  while (engines.some((engine) => engine.id === `engine-${suffix}`)) {
    suffix++;
  }

  const engine = {
    id: `engine-${suffix}`,
    name: "New engine",
    urlTemplate: "",
  };

  engines.push(engine);
  selectedEngineId.value = engine.id;
}

function removeSearchEngine(engineId: string): void {
  const engines = settings.value.engines;

  if (engines.length <= 1) {
    return;
  }
  settings.value.engines = engines.filter((engine) => engine.id !== engineId);
  if (settings.value.engine === engineId) {
    settings.value.engine = settings.value.engines[0]!.id;
  }
  selectedEngineId.value = undefined;
}

function addSearchBang(): void {
  if (settings.value.bangs.length >= 32) {
    return;
  }
  settings.value.bangs.push({ name: "New bang", bang: "!", urlTemplate: "" });
  selectedBangIndex.value = settings.value.bangs.length - 1;
}

function removeSearchBang(index: number): void {
  settings.value.bangs.splice(index, 1);
  selectedBangIndex.value = undefined;
}
</script>

<template>
  <div class="search-settings">
    <nav
      class="search-settings__navigation"
      aria-label="Search widget settings"
    >
      <BaseButton
        v-for="panel in ['general', 'engines', 'bangs'] as const"
        :key="panel"
        variant="quiet"
        :aria-pressed="activePanel === panel"
        @click="activePanel = panel"
      >
        {{
          panel === "general"
            ? "Widget"
            : panel === "engines"
              ? "Engines"
              : "Bangs"
        }}
      </BaseButton>
    </nav>
    <fieldset
      v-show="activePanel === 'general'"
      :disabled="activePanel !== 'general'"
    >
      <legend>Widget</legend>
      <label :for="`widget-title-${settings.id}`">Title</label>
      <input
        :id="`widget-title-${settings.id}`"
        v-model="settings.title"
        required
        maxlength="16"
      />
      <label :for="`widget-engine-${settings.id}`">Default engine</label>
      <select :id="`widget-engine-${settings.id}`" v-model="settings.engine">
        <option
          v-for="engine in settings.engines"
          :key="engine.id"
          :value="engine.id"
        >
          {{ engine.name || "Unnamed engine" }}
        </option>
      </select>
      <label :for="`widget-placeholder-${settings.id}`">Placeholder</label>
      <input
        :id="`widget-placeholder-${settings.id}`"
        v-model="settings.placeholder"
        required
        maxlength="24"
      />
      <label class="search-settings__toggle">
        <input
          :checked="settings.showTitle !== false"
          type="checkbox"
          @change="
            settings.showTitle = ($event.target as HTMLInputElement).checked
          "
        />
        Show title
      </label>
      <label class="search-settings__toggle">
        <input
          :checked="settings.showButton !== false"
          type="checkbox"
          @change="
            settings.showButton = ($event.target as HTMLInputElement).checked
          "
        />
        Show search button
      </label>
      <label class="search-settings__toggle">
        <input v-model="settings.autofocus" type="checkbox" />
        Autofocus on page load
      </label>
      <label class="search-settings__toggle">
        <input v-model="settings.focusShortcut" type="checkbox" />
        Press s to focus search
      </label>
      <TransparencySlider
        v-model="transparency"
        :inherited-value="globalTransparency"
      />
    </fieldset>
    <fieldset
      v-show="activePanel === 'engines'"
      :disabled="activePanel !== 'engines'"
      class="search-settings__panel"
      aria-label="Search engines"
    >
      <template v-if="selectedEngine">
        <BaseButton
          class="search-settings__back"
          variant="quiet"
          @click="selectedEngineId = undefined"
        >
          <BaseIcon name="arrowLeft" :size="20" />
          Engines
        </BaseButton>
        <label :for="`engine-name-${settings.id}`">Name</label>
        <input
          :id="`engine-name-${settings.id}`"
          v-model="selectedEngine.name"
          maxlength="16"
          required
        />
        <label :for="`engine-template-${settings.id}`">URL template</label>
        <input
          :id="`engine-template-${settings.id}`"
          v-model="selectedEngine.urlTemplate"
          placeholder="https://example.com/search?q={query}"
          maxlength="120"
          required
        />
        <label :for="`engine-autocomplete-${settings.id}`">
          Autocomplete URL (optional)
        </label>
        <input
          :id="`engine-autocomplete-${settings.id}`"
          :value="selectedEngine.suggestionUrlTemplate ?? ''"
          placeholder="https://example.com/suggest?q={query}"
          maxlength="120"
          @input="setAutocompleteUrl(($event.target as HTMLInputElement).value)"
        />
        <p class="search-settings__hint">
          Use one {query} in each URL. Leave it blank to disable it or enter a
          custom provider URL.
        </p>
      </template>
      <template v-else>
        <div class="search-settings__heading">
          <h2>Search engines</h2>
          <BaseButton
            variant="quiet"
            :disabled="settings.engines.length >= 16"
            @click="addSearchEngine"
          >
            + Add
          </BaseButton>
        </div>
        <div
          v-for="engine in settings.engines"
          :key="engine.id"
          class="search-settings__row"
        >
          <BaseButton
            class="search-settings__entry"
            variant="quiet"
            @click="selectedEngineId = engine.id"
          >
            <strong>{{ engine.name || "Unnamed engine" }}</strong>
            <span>
              {{
                engine.id === settings.engine
                  ? "Default engine"
                  : "Search engine"
              }}
            </span>
          </BaseButton>
          <BaseButton
            variant="quiet"
            :disabled="settings.engines.length <= 1"
            :aria-label="`Remove ${engine.name || 'engine'}`"
            @click="removeSearchEngine(engine.id)"
          >
            <BaseIcon name="close" />
          </BaseButton>
        </div>
      </template>
    </fieldset>
    <fieldset
      v-show="activePanel === 'bangs'"
      :disabled="activePanel !== 'bangs'"
      class="search-settings__panel"
      aria-label="Bangs"
    >
      <template v-if="selectedBang">
        <BaseButton
          class="search-settings__back"
          variant="quiet"
          @click="selectedBangIndex = undefined"
        >
          <BaseIcon name="arrowLeft" :size="20" />
          Bangs
        </BaseButton>
        <label :for="`bang-name-${settings.id}`">Name</label>
        <input
          :id="`bang-name-${settings.id}`"
          v-model="selectedBang.name"
          maxlength="16"
          required
        />
        <label :for="`bang-trigger-${settings.id}`">Bang</label>
        <input
          :id="`bang-trigger-${settings.id}`"
          v-model="selectedBang.bang"
          placeholder="!yt"
          maxlength="17"
          required
        />
        <label :for="`bang-template-${settings.id}`">URL template</label>
        <input
          :id="`bang-template-${settings.id}`"
          v-model="selectedBang.urlTemplate"
          placeholder="https://example.com/find?q={query}"
          maxlength="120"
          required
        />
        <p class="search-settings__hint">
          Use !name followed by a query. !! is reserved.
        </p>
      </template>
      <template v-else>
        <div class="search-settings__heading">
          <h2>Bangs</h2>
          <BaseButton
            variant="quiet"
            :disabled="settings.bangs.length >= 32"
            @click="addSearchBang"
          >
            + Add
          </BaseButton>
        </div>
        <p v-if="!settings.bangs.length" class="search-settings__hint">
          No bangs yet. Add a shortcut to a website's search.
        </p>
        <div
          v-for="(mapping, index) in settings.bangs"
          :key="index"
          class="search-settings__row"
        >
          <BaseButton
            class="search-settings__entry"
            variant="quiet"
            @click="selectedBangIndex = index"
          >
            <strong>{{ mapping.bang || "New bang" }}</strong>
            <span>{{ mapping.name }}</span>
          </BaseButton>
          <BaseButton
            variant="quiet"
            :aria-label="`Remove ${mapping.bang || 'bang'}`"
            @click="removeSearchBang(index)"
          >
            <BaseIcon name="close" />
          </BaseButton>
        </div>
      </template>
    </fieldset>
  </div>
</template>

<style scoped lang="scss">
.search-settings {
  display: grid;
  gap: var(--spacing-sp4);
  min-width: 0;
  &__navigation {
    display: flex;
    gap: var(--spacing-sp1);
    border-bottom: 1px solid var(--color-border-muted);
    button {
      flex: 1;
    }
    [aria-pressed="true"] {
      color: var(--color-accent);
      border-bottom-color: var(--color-accent);
      border-radius: 0;
    }
  }
  fieldset,
  &__panel {
    display: grid;
    gap: var(--spacing-sp2);
    min-width: 0;
    padding: 0;
    margin: 0;
    border: 0;
  }
  legend {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  &__heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--spacing-sp2);
    h2 {
      font-size: var(--type-body);
      font-weight: 400;
    }
  }
  &__row {
    display: flex;
    align-items: center;
    min-width: 0;
    border: 1px solid var(--color-border-muted);
    border-radius: var(--radius-control);
  }
  &__entry {
    display: grid;
    flex: 1;
    min-width: 0;
    gap: var(--spacing-sp1);
    text-align: left;
    padding: var(--spacing-sp3);
    strong {
      overflow-wrap: anywhere;
      color: var(--color-text);
      font-weight: 400;
    }
    span {
      color: var(--color-text-muted);
      font-size: var(--type-small);
    }
  }
  &__back {
    display: inline-flex;
    align-items: center;
    gap: var(--spacing-sp2);
    justify-self: start;
  }
  &__hint {
    font-size: var(--type-small);
    color: var(--color-text-muted);
  }
  &__toggle {
    display: flex;
    align-items: center;
    gap: var(--spacing-sp2);
    min-height: 44px;
    input {
      width: auto;
      min-height: auto;
    }
  }
  input:not([type="checkbox"]),
  select {
    width: 100%;
    min-width: 0;
    min-height: 44px;
    padding: var(--spacing-sp2) var(--spacing-sp3);
    color: var(--color-text);
    background: var(--color-surface);
    border: 1px solid var(--color-border-muted);
    border-radius: var(--radius-control);
    font: inherit;
  }
}
</style>
