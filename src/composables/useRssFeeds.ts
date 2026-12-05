import { effectScope, onScopeDispose, shallowRef, watch } from "vue";

import { useFeed } from "~/composables/useFeed";
import type { RssSource } from "~shared/configuration";

export function useRssFeeds(
  getSources: () => RssSource[],
  isEnabled: () => boolean,
) {
  const subscriptions = shallowRef(
    new Map<
      string,
      {
        url: string;
        scope: ReturnType<typeof effectScope>;
        feed: ReturnType<typeof useFeed>;
      }
    >(),
  );

  watch(
    () => getSources().map(({ id, url }) => [id, url] as const),
    (sources) => {
      const next = new Map(subscriptions.value);
      const urls = new Map(sources);

      for (const [id, subscription] of next) {
        if (urls.get(id) !== subscription.url) {
          subscription.scope.stop();
          next.delete(id);
        }
      }
      for (const [id, url] of urls) {
        if (!next.has(id)) {
          const scope = effectScope(true);
          const feed = scope.run(() =>
            useFeed(
              () => id,
              () => url,
              isEnabled,
            ),
          )!;

          next.set(id, { url, scope, feed });
        }
      }
      subscriptions.value = next;
    },
    { immediate: true },
  );

  onScopeDispose(() => {
    for (const subscription of subscriptions.value.values()) {
      subscription.scope.stop();
    }
  });

  return subscriptions;
}
