<script setup lang="ts">
import { computed } from "vue";

import BaseButton from "~/components/atoms/BaseButton.vue";

import { useRssFeeds } from "~/composables/useRssFeeds";
import { mergeRssArticles } from "~/widgets/rss/articles";
import type { RssWidget } from "~shared/configuration";
import type { FeedItem } from "~shared/feeds";

const props = withDefaults(
  defineProps<{ settings: RssWidget; preview?: boolean; editable?: boolean }>(),
  { preview: false, editable: false },
);
const subscriptions = useRssFeeds(
  () => (props.preview ? [] : props.settings.sources),
  () => !props.preview && !props.editable,
);

function getFeedLabel(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

function createPreviewArticles(
  sourceId: string,
  sourceIndex: number,
): FeedItem[] {
  return Array.from({ length: 5 }, (_, index) => ({
    id: `preview-${sourceId}-${index}`,
    title:
      index === 0 && sourceIndex === 0
        ? "The latest from your feed"
        : `Article ${sourceIndex * 5 + index + 1}`,
    url: `https://example.com/article-${sourceIndex}-${index}`,
    publishedAt: new Date(
      Date.now() - (6 + index + sourceIndex) * 60 * 60 * 1000,
    ).toISOString(),
    excerpt: "Article excerpts appear here when enabled.",
  }));
}

const feeds = computed(() =>
  props.settings.sources.map((source, index) => {
    const feed = subscriptions.value.get(source.id)?.feed;
    const snapshot = feed?.snapshot.value;

    return {
      id: source.id,
      label:
        source.label ||
        snapshot?.title ||
        getFeedLabel(source.url) ||
        `Feed ${index + 1}`,
      items: props.preview
        ? createPreviewArticles(source.id, index)
        : (snapshot?.items ?? []),
      itemLimit: source.itemLimit,
      loading: !snapshot || snapshot.status === "loading",
      failed: Boolean(
        feed?.error.value ||
        snapshot?.status === "stale" ||
        snapshot?.status === "error",
      ),
      retry: feed?.error.value ? feed.reloadFeed : undefined,
    };
  }),
);
const columns = computed(() =>
  props.settings.columns.map((column) => {
    const columnFeeds = feeds.value.filter((feed) =>
      column.sourceIds.includes(feed.id),
    );

    return {
      feeds: columnFeeds,
      items: mergeRssArticles(columnFeeds, column.itemLimit),
      loading: columnFeeds.some((feed) => feed.loading && !feed.failed),
      failedFeeds: columnFeeds.filter((feed) => feed.failed),
      label: columnFeeds.length === 1 ? columnFeeds[0]?.label : undefined,
    };
  }),
);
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
    <div
      class="rss-widget__columns"
      :class="{ 'rss-widget__columns--multiple': columns.length > 1 }"
    >
      <section
        v-for="(column, index) in columns"
        :key="index"
        class="rss-widget__column"
      >
        <p
          v-if="settings.showSource && column.label"
          class="rss-widget__source"
        >
          {{ column.label }}
        </p>
        <div
          v-for="feed in column.failedFeeds"
          :key="feed.id"
          class="rss-widget__notice"
          role="status"
        >
          <p>
            <strong v-if="!column.label || !settings.showSource">
              {{ feed.label }}:
            </strong>
            {{
              feed.items.length
                ? "Could not refresh. Showing saved articles."
                : "Feed is unavailable."
            }}
          </p>
          <BaseButton
            v-if="feed.retry"
            variant="quiet"
            :disabled="editable"
            @click="feed.retry"
          >
            Retry
          </BaseButton>
        </div>
        <p
          v-if="!preview && column.loading && !column.items.length"
          role="status"
        >
          {{ editable ? "Save to load articles." : "Loading articles…" }}
        </p>
        <p
          v-else-if="!column.failedFeeds.length && !column.items.length"
          role="status"
        >
          {{
            column.feeds.length
              ? "No articles yet."
              : "Assign a feed to this column."
          }}
        </p>
        <ol v-if="column.items.length" class="rss-widget__articles">
          <li v-for="item in column.items" :key="item.id">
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
                  :is="
                    item.discussionUrl && !preview && !editable ? 'a' : 'span'
                  "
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
                <span v-if="settings.showSource && column.feeds.length > 1">
                  {{ item.sourceLabel }}
                </span>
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
      </section>
    </div>
  </div>
</template>

<style scoped lang="scss">
.rss-widget {
  min-width: 0;
  container-type: inline-size;
  &__columns {
    display: grid;
    gap: var(--spacing-sp4);
  }
  &__column {
    min-width: 0;
  }
  @container (min-width: 28rem) {
    &__columns--multiple {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      .rss-widget__column:nth-child(even) {
        padding-inline-start: var(--spacing-sp3);
        border-inline-start: 1px solid var(--color-border-muted);
      }
    }
  }
  &__source {
    color: var(--color-accent);
    font-size: var(--type-headline);
    margin-bottom: var(--spacing-sp3);
    overflow-wrap: anywhere;
    font-weight: 650;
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
    gap: var(--spacing-sp1);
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
  &__title {
    font-size: var(--type-headline);
    font-weight: 550;
  }
  &__metadata {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    column-gap: var(--spacing-sp3);
    row-gap: var(--spacing-sp1);
    color: var(--color-text-muted);
    font-family: var(--type-family);
    font-size: var(--type-metadata);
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
