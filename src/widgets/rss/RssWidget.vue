<script setup lang="ts">
import { computed } from "vue";

import BaseButton from "~/components/atoms/BaseButton.vue";

import { useFeed } from "~/composables/useFeed";
import type { RssWidget } from "~shared/configuration";
import type { FeedSnapshot } from "~shared/feeds";

const props = withDefaults(
  defineProps<{ settings: RssWidget; preview?: boolean; editable?: boolean }>(),
  { preview: false, editable: false },
);
const { snapshot, error, reloadFeed } = useFeed(
  () => props.settings.id,
  () => props.settings.source.url,
  () => !props.preview && !props.editable,
);
const previewSnapshot: FeedSnapshot = {
  status: "ready",
  title: "Feed name",
  updatedAt: null,
  error: null,
  items: Array.from({ length: 5 }, (_, index) => ({
    id: `preview-${index}`,
    title: index === 0 ? "The latest from your feed" : `Article ${index + 1}`,
    url: "https://example.com/article",
    publishedAt: new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString(),
    excerpt: "Article excerpts appear here when enabled.",
  })),
};
const currentFeed = computed(() =>
  props.preview ? previewSnapshot : snapshot.value,
);
const displayedItems = computed(
  () => currentFeed.value?.items.slice(0, props.settings.itemLimit) ?? [],
);
const sourceLabel = computed(() => {
  if (currentFeed.value?.title) {
    return currentFeed.value.title;
  }
  try {
    return new URL(props.settings.source.url).hostname;
  } catch {
    return "Feed";
  }
});
const dateFormat = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
});

function formatArticleDate(value: string): string {
  return dateFormat.format(new Date(value));
}

function getArticleHostname(url: string): string {
  return new URL(url).hostname;
}

function formatArticleAge(value: string): string {
  const minutes = Math.max(
    0,
    Math.floor((Date.now() - Date.parse(value)) / 60000),
  );
  const hours = Math.floor(minutes / 60);

  if (hours >= 24) {
    return `${Math.floor(hours / 24)}d`;
  }
  return hours ? `${hours}h` : minutes ? `${minutes}m` : "Just now";
}
</script>

<template>
  <div class="rss-widget">
    <p v-if="settings.showSource" class="rss-widget__source">
      {{ sourceLabel }}
    </p>
    <div
      v-if="!preview && (error || currentFeed?.error)"
      class="rss-widget__notice"
      role="status"
    >
      <p>
        {{
          displayedItems.length
            ? "Could not refresh. Showing saved articles."
            : "Feed is unavailable."
        }}
      </p>
      <BaseButton
        v-if="error"
        variant="quiet"
        :disabled="editable"
        @click="reloadFeed"
      >
        Retry
      </BaseButton>
    </div>
    <p
      v-else-if="!preview && (!currentFeed || currentFeed.status === 'loading')"
      role="status"
    >
      {{ editable ? "Save to load articles." : "Loading articles…" }}
    </p>
    <p
      v-else-if="currentFeed?.status === 'ready' && !displayedItems.length"
      role="status"
    >
      No articles yet.
    </p>
    <ol v-if="displayedItems.length" class="rss-widget__articles">
      <li v-for="item in displayedItems" :key="item.id">
        <article>
          <a
            class="rss-widget__title"
            :href="preview || editable ? undefined : item.url"
            :aria-disabled="preview || editable || undefined"
            rel="noreferrer"
          >
            {{ item.title }}
          </a>
          <div
            v-if="
              (settings.showTimestamp && item.publishedAt) ||
              item.points !== undefined ||
              item.commentCount !== undefined ||
              item.discussionUrl ||
              settings.showSource
            "
            class="rss-widget__metadata"
          >
            <time
              v-if="settings.showTimestamp && item.publishedAt"
              :datetime="item.publishedAt"
              :title="formatArticleDate(item.publishedAt)"
            >
              {{ formatArticleAge(item.publishedAt) }}
            </time>
            <span v-if="item.points !== undefined">
              {{ item.points }} {{ item.points === 1 ? "point" : "points" }}
            </span>
            <component
              :is="item.discussionUrl && !preview && !editable ? 'a' : 'span'"
              v-if="item.commentCount !== undefined || item.discussionUrl"
              :href="preview || editable ? undefined : item.discussionUrl"
              :rel="
                item.discussionUrl && !preview && !editable
                  ? 'noreferrer'
                  : undefined
              "
            >
              {{
                item.commentCount === undefined
                  ? "Discussion"
                  : `${item.commentCount} ${item.commentCount === 1 ? "comment" : "comments"}`
              }}
            </component>
            <a
              v-if="settings.showSource"
              :href="preview || editable ? undefined : item.url"
              :title="item.url"
              rel="noreferrer"
            >
              {{ getArticleHostname(item.url) }}
            </a>
          </div>
          <p
            v-if="settings.showExcerpt && item.excerpt"
            class="rss-widget__excerpt"
          >
            {{ item.excerpt }}
          </p>
        </article>
      </li>
    </ol>
  </div>
</template>

<style scoped lang="scss">
.rss-widget {
  min-width: 0;
  &__source {
    color: var(--color-accent);
    font-size: var(--type-small);
    margin-bottom: var(--spacing-sp3);
    overflow-wrap: anywhere;
  }
  &__notice {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--spacing-sp2);
    color: var(--color-warning);
    font-size: var(--type-small);
    margin-bottom: var(--spacing-sp3);
  }
  &__articles {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  li + li {
    border-top: 1px solid var(--color-border-muted);
    margin-top: var(--spacing-sp3);
    padding-top: var(--spacing-sp3);
  }
  article {
    display: grid;
    gap: var(--spacing-sp2);
    overflow-wrap: anywhere;
  }
  a {
    color: var(--color-text);
    line-height: 1.5;
    text-decoration: none;
    &:visited {
      color: var(--color-text-muted);
    }
    &[href]:hover {
      color: var(--color-accent);
    }
  }
  &__metadata {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    column-gap: var(--spacing-sp3);
    row-gap: var(--spacing-sp1);
    color: var(--color-text-muted);
    font-size: var(--type-small);
    a {
      color: inherit;
    }
  }
  &__excerpt {
    color: var(--color-text-muted);
    font-size: var(--type-small);
    line-height: 1.6;
  }
}
</style>
