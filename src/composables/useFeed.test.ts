import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRenderer, ref } from "vue";

import { loadFeedSnapshot } from "~/api/feeds";
import { useFeed } from "~/composables/useFeed";
import type { FeedSnapshot } from "~shared/feeds";

vi.mock("~/api/feeds", () => ({ loadFeedSnapshot: vi.fn() }));

const ready: FeedSnapshot = {
  status: "ready",
  title: "Feed",
  items: [],
  updatedAt: "2026-11-13T12:00:00Z",
  error: null,
};
const cleanup: (() => void)[] = [];

function mountFeed(enabled = true) {
  const feedId = ref("rss-first");
  const sourceUrl = ref("https://example.com/feed");
  const active = ref(enabled);
  let feed!: ReturnType<typeof useFeed>;
  const renderer = createRenderer<object, object>({
    patchProp() {},
    insert() {},
    remove() {},
    createElement: () => ({}),
    createText: () => ({}),
    createComment: () => ({}),
    setText() {},
    setElementText() {},
    parentNode: () => null,
    nextSibling: () => null,
  });
  const app = renderer.createApp({
    setup() {
      feed = useFeed(
        () => feedId.value,
        () => sourceUrl.value,
        () => active.value,
      );
      return () => null;
    },
  });

  app.mount({});

  const unmount = () => app.unmount();

  cleanup.push(unmount);
  return { feed, feedId, sourceUrl, active, unmount };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(loadFeedSnapshot).mockReset().mockResolvedValue(ready);
});

afterEach(() => {
  cleanup.splice(0).forEach((unmount) => unmount());
  vi.useRealTimers();
});

describe("RSS client lifecycle", () => {
  it("does not fetch in preview/edit mode and polls loading until cached results arrive", async () => {
    const instance = mountFeed(false);

    expect(loadFeedSnapshot).not.toHaveBeenCalled();
    vi.mocked(loadFeedSnapshot).mockResolvedValueOnce({
      ...ready,
      status: "loading",
      updatedAt: null,
    });
    instance.active.value = true;
    await vi.advanceTimersByTimeAsync(0);
    expect(instance.feed.snapshot.value?.status).toBe("loading");
    await vi.advanceTimersByTimeAsync(1000);
    expect(instance.feed.snapshot.value?.status).toBe("ready");
    await vi.advanceTimersByTimeAsync(29999);
    expect(loadFeedSnapshot).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(loadFeedSnapshot).toHaveBeenCalledTimes(3);
  });

  it("keeps cached items during a client failure and supports retry", async () => {
    const instance = mountFeed();

    await vi.advanceTimersByTimeAsync(0);
    vi.mocked(loadFeedSnapshot).mockRejectedValueOnce(new Error("offline"));
    await instance.feed.reloadFeed();
    expect(instance.feed.snapshot.value).toEqual(ready);
    expect(instance.feed.error.value).toBe("Feed is unavailable.");
    await instance.feed.reloadFeed();
    expect(instance.feed.error.value).toBeNull();
  });

  it("aborts old sources and ignores results completed after a source change", async () => {
    let completeOld!: (value: FeedSnapshot) => void;

    vi.mocked(loadFeedSnapshot).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          completeOld = resolve;
        }),
    );

    const instance = mountFeed();
    const signal = vi.mocked(loadFeedSnapshot).mock.calls[0]![1];

    instance.sourceUrl.value = "https://other.example/feed";
    expect(signal.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    completeOld({ ...ready, title: "Old source" });
    await vi.advanceTimersByTimeAsync(0);
    expect(instance.feed.snapshot.value?.title).toBe("Feed");
  });

  it("cancels work on disable/unmount and never schedules another poll", async () => {
    vi.mocked(loadFeedSnapshot).mockImplementation(
      (_id, signal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason), {
            once: true,
          });
        }),
    );

    const instance = mountFeed();
    const signal = vi.mocked(loadFeedSnapshot).mock.calls[0]![1];

    instance.active.value = false;
    expect(signal.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(60000);
    expect(loadFeedSnapshot).toHaveBeenCalledOnce();
    instance.active.value = true;

    const secondSignal = vi.mocked(loadFeedSnapshot).mock.calls.at(-1)![1];

    instance.unmount();
    expect(secondSignal.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(60000);
    expect(loadFeedSnapshot).toHaveBeenCalledTimes(2);
  });

  it("times out a stalled snapshot request without blocking another widget", async () => {
    vi.mocked(loadFeedSnapshot).mockImplementationOnce(
      (_id, signal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason), {
            once: true,
          });
        }),
    );

    const stalled = mountFeed();
    const fast = mountFeed();

    await vi.advanceTimersByTimeAsync(5000);
    expect(stalled.feed.error.value).toBe("Feed is unavailable.");
    expect(fast.feed.snapshot.value?.status).toBe("ready");
  });
});
