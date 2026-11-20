import { onBeforeUnmount, shallowRef, watch } from "vue";

import { loadFeedSnapshot } from "~/api/feeds";
import type { FeedSnapshot } from "~shared/feeds";

export function useFeed(
  getFeedId: () => string,
  getSourceUrl: () => string,
  isEnabled: () => boolean,
) {
  const snapshot = shallowRef<FeedSnapshot>();
  const error = shallowRef<string | null>(null);
  let activeRequest: AbortController | undefined;
  let pollTimer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  function cancelFeedRequest() {
    clearTimeout(pollTimer);
    pollTimer = undefined;
    activeRequest?.abort();
    activeRequest = undefined;
  }

  async function reloadFeed() {
    cancelFeedRequest();
    if (disposed || !isEnabled()) {
      return;
    }

    const request = new AbortController();
    const timeout = setTimeout(() => request.abort(), 5000);

    activeRequest = request;
    try {
      const result = await loadFeedSnapshot(getFeedId(), request.signal);

      if (activeRequest !== request || disposed) {
        return;
      }
      snapshot.value = result;
      error.value = null;
    } catch {
      if (activeRequest === request && !disposed) {
        error.value = "Feed is unavailable.";
      }
    } finally {
      clearTimeout(timeout);
      if (activeRequest === request && !disposed) {
        activeRequest = undefined;
        pollTimer = setTimeout(
          () => void reloadFeed(),
          snapshot.value?.status === "loading" && !error.value ? 1000 : 30000,
        );
      }
    }
  }

  watch(
    [getFeedId, getSourceUrl, isEnabled],
    (current, previous) => {
      cancelFeedRequest();
      if (
        !previous ||
        current[0] !== previous[0] ||
        current[1] !== previous[1]
      ) {
        snapshot.value = undefined;
        error.value = null;
      }
      void reloadFeed();
    },
    { immediate: true, flush: "sync" },
  );

  onBeforeUnmount(() => {
    disposed = true;
    cancelFeedRequest();
  });

  return { snapshot, error, reloadFeed };
}
