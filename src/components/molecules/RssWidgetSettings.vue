<script setup lang="ts">
import { ref } from "vue";

import BaseButton from "~/components/atoms/BaseButton.vue";
import BaseIcon from "~/components/atoms/BaseIcon.vue";
import TransparencySlider from "~/components/atoms/TransparencySlider.vue";

import { createRssSource } from "~/widgets/rss/settings";
import {
  maximumFeedSources,
  type RssSource,
  type RssWidget,
} from "~shared/configuration";

defineProps<{ globalTransparency: number }>();

const transparency = defineModel<number | undefined>("transparency", {
  required: true,
});
const settings = defineModel<RssWidget>("settings", {
  required: true,
});
const openSourceId = ref(settings.value.sources[0]?.id);
const tabs = ["Display", "Feeds", "Layout"] as const;
const activeTab = ref<(typeof tabs)[number]>("Display");

function getSourceLabel(source: RssSource, index: number): string {
  return source.label || source.url || `Feed ${index + 1}`;
}

function addFeedSource(): void {
  const source = createRssSource();

  settings.value.sources.push(source);
  settings.value.columns[0]?.sourceIds.push(source.id);
  openSourceId.value = source.id;
}

function moveFeedSource(index: number, direction: -1 | 1): void {
  const destination = index + direction;
  const sources = settings.value.sources;
  const source = sources[index];
  const neighbor = sources[destination];

  if (source && neighbor) {
    sources[index] = neighbor;
    sources[destination] = source;
  }
}

function removeFeedSource(index: number): void {
  const sources = settings.value.sources;
  const [removed] = sources.splice(index, 1);

  if (removed) {
    settings.value.columns = settings.value.columns
      .map((column) => ({
        ...column,
        sourceIds: column.sourceIds.filter((id) => id !== removed.id),
      }))
      .filter((column) => column.sourceIds.length > 0);
  }
  if (openSourceId.value === removed?.id) {
    openSourceId.value = (sources[index] ?? sources[index - 1])?.id;
  }
}

function addFeedColumn(): void {
  const donor = settings.value.columns.findLast(
    (column) => column.sourceIds.length > 1,
  );
  const sourceId = donor?.sourceIds.pop();

  if (donor && sourceId) {
    settings.value.columns.push({
      sourceIds: [sourceId],
      itemLimit: donor.itemLimit,
    });
  }
}

function removeFeedColumn(index: number): void {
  const [removed] = settings.value.columns.splice(index, 1);

  if (removed) {
    settings.value.columns[0]?.sourceIds.push(...removed.sourceIds);
  }
}

function assignFeedColumn(sourceId: string, event: Event): void {
  const columns = settings.value.columns;
  const destination =
    columns[Number((event.target as HTMLSelectElement).value)];

  if (!destination || destination.sourceIds.includes(sourceId)) {
    return;
  }
  for (const column of columns) {
    column.sourceIds = column.sourceIds.filter((id) => id !== sourceId);
  }
  destination.sourceIds.push(sourceId);
}

function updateFeedItemLimit(source: RssSource, event: Event): void {
  const input = event.target as HTMLInputElement;

  if (input.value === "") {
    delete source.itemLimit;
  } else {
    source.itemLimit = input.valueAsNumber;
  }
}

function updateFeedLabel(source: RssSource, event: Event): void {
  const label = (event.target as HTMLInputElement).value.trim();

  if (label) {
    source.label = label;
  } else {
    delete source.label;
  }
}
</script>

<template>
  <div class="rss-settings">
    <nav class="rss-settings__navigation" aria-label="RSS settings">
      <BaseButton
        v-for="tab in tabs"
        :key="tab"
        variant="quiet"
        :aria-pressed="activeTab === tab"
        @click="activeTab = tab"
      >
        {{ tab }}
      </BaseButton>
    </nav>
    <fieldset v-if="activeTab === 'Display'" aria-label="Display settings">
      <label :for="`rss-title-${settings.id}`">Title</label>
      <input
        :id="`rss-title-${settings.id}`"
        v-model="settings.title"
        maxlength="16"
        required
      />
      <label class="rss-settings__toggle">
        <input v-model="settings.showTitle" type="checkbox" />
        Show title
      </label>
      <label class="rss-settings__toggle">
        <input v-model="settings.showSource" type="checkbox" />
        Show source
      </label>
      <label class="rss-settings__toggle">
        <input v-model="settings.showTimestamp" type="checkbox" />
        Show timestamps
      </label>
      <label class="rss-settings__toggle">
        <input v-model="settings.showExcerpt" type="checkbox" />
        Show excerpts
      </label>
      <TransparencySlider
        v-model="transparency"
        :inherited-value="globalTransparency"
      />
    </fieldset>
    <fieldset v-else-if="activeTab === 'Feeds'" aria-label="Feed settings">
      <div class="rss-settings__source-heading">
        <h2>Feeds</h2>
        <BaseButton
          variant="quiet"
          :disabled="settings.sources.length >= maximumFeedSources"
          @click="addFeedSource"
        >
          + Add feed
        </BaseButton>
      </div>
      <div
        v-for="(source, index) in settings.sources"
        :key="source.id"
        class="rss-settings__source"
      >
        <div class="rss-settings__source-row">
          <BaseButton
            variant="quiet"
            class="rss-settings__source-name"
            :aria-expanded="openSourceId === source.id"
            @click="
              openSourceId = openSourceId === source.id ? undefined : source.id
            "
          >
            {{ getSourceLabel(source, index) }}
          </BaseButton>
          <BaseButton
            variant="quiet"
            :disabled="index === 0"
            :aria-label="`Move feed ${index + 1} up`"
            @click="moveFeedSource(index, -1)"
          >
            <BaseIcon name="arrowUp" />
          </BaseButton>
          <BaseButton
            variant="quiet"
            :disabled="index === settings.sources.length - 1"
            :aria-label="`Move feed ${index + 1} down`"
            @click="moveFeedSource(index, 1)"
          >
            <BaseIcon name="arrowDown" />
          </BaseButton>
          <BaseButton
            variant="quiet"
            :disabled="settings.sources.length === 1"
            :aria-label="`Remove feed ${index + 1}`"
            @click="removeFeedSource(index)"
          >
            <BaseIcon name="close" />
          </BaseButton>
        </div>
        <div
          v-if="openSourceId === source.id"
          class="rss-settings__source-fields"
        >
          <label :for="`rss-url-${source.id}`">Feed URL</label>
          <input
            :id="`rss-url-${source.id}`"
            v-model.trim="source.url"
            type="url"
            maxlength="120"
            placeholder="https://example.com/feed.xml"
            required
          />
          <label :for="`rss-label-${source.id}`">Label (optional)</label>
          <input
            :id="`rss-label-${source.id}`"
            :value="source.label"
            maxlength="32"
            @input="updateFeedLabel(source, $event)"
          />
          <label :for="`rss-refresh-${source.id}`">
            Refresh interval (minutes)
          </label>
          <input
            :id="`rss-refresh-${source.id}`"
            v-model.number="source.refreshMinutes"
            type="number"
            min="5"
            max="1440"
            required
          />
          <label :for="`rss-source-limit-${source.id}`">
            Feed article limit (optional)
          </label>
          <input
            :id="`rss-source-limit-${source.id}`"
            :value="source.itemLimit"
            type="number"
            min="1"
            max="100"
            @input="updateFeedItemLimit(source, $event)"
          />
        </div>
      </div>
    </fieldset>
    <fieldset v-else aria-label="Layout settings">
      <div class="rss-settings__source-heading">
        <h2>Columns</h2>
        <BaseButton
          variant="quiet"
          :disabled="
            !settings.columns.some((column) => column.sourceIds.length > 1)
          "
          @click="addFeedColumn"
        >
          + Add column
        </BaseButton>
      </div>
      <p class="rss-settings__help">
        Each column shows its feeds newest first.
      </p>
      <div
        v-for="(column, index) in settings.columns"
        :key="index"
        class="rss-settings__column"
      >
        <label :for="`rss-limit-${settings.id}-${index}`">
          Column {{ index + 1 }} limit
        </label>
        <input
          :id="`rss-limit-${settings.id}-${index}`"
          v-model.number="column.itemLimit"
          type="number"
          min="1"
          max="100"
          required
        />
        <BaseButton
          v-if="settings.columns.length > 1"
          variant="quiet"
          :aria-label="`Remove column ${index + 1}`"
          @click="removeFeedColumn(index)"
        >
          <BaseIcon name="close" />
        </BaseButton>
        <p v-if="!column.sourceIds.length" class="rss-settings__help">
          Assign at least one feed.
        </p>
      </div>
      <template v-if="settings.columns.length > 1">
        <label
          v-for="(source, index) in settings.sources"
          :key="source.id"
          class="rss-settings__assignment"
        >
          <span :title="getSourceLabel(source, index)">
            {{ getSourceLabel(source, index) }}
          </span>
          <select
            :aria-label="`Column for ${getSourceLabel(source, index)}`"
            :value="
              settings.columns.findIndex((column) =>
                column.sourceIds.includes(source.id),
              )
            "
            @change="assignFeedColumn(source.id, $event)"
          >
            <option
              v-for="(_, columnIndex) in settings.columns"
              :key="columnIndex"
              :value="columnIndex"
            >
              Column {{ columnIndex + 1 }}
            </option>
          </select>
        </label>
      </template>
    </fieldset>
  </div>
</template>

<style scoped lang="scss">
.rss-settings {
  container-type: inline-size;
  display: grid;
  gap: var(--spacing-sp2);
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
  fieldset {
    display: grid;
    gap: var(--spacing-sp2);
    min-width: 0;
    padding: 0;
    margin: 0;
    border: 0;
  }
  &__navigation {
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    background: var(--color-surface);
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
  &__help {
    font-size: var(--type-small);
    color: var(--color-text-muted);
  }
  &__column {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 4.5rem auto;
    align-items: center;
    gap: var(--spacing-sp2);
    min-width: 0;
    > label {
      overflow-wrap: anywhere;
    }
    > p {
      grid-column: 1 / -1;
    }
  }
  &__assignment {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 8rem);
    align-items: center;
    gap: var(--spacing-sp2);
    min-width: 0;

    > span {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    @container (max-width: 16rem) {
      grid-template-columns: minmax(0, 1fr);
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
  &__source-heading,
  &__source-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  &__source-heading h2 {
    font-size: var(--type-body);
    font-weight: 400;
  }
  &__source {
    min-width: 0;
    border: 1px solid var(--color-border-muted);
    border-radius: var(--radius-control);
  }
  &__source-name {
    flex: 1;
    text-align: start;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  &__source-fields {
    display: grid;
    gap: var(--spacing-sp2);
    padding: var(--spacing-sp3);
    border-top: 1px solid var(--color-border-muted);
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
}
</style>
