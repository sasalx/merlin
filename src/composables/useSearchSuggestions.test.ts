import { afterEach, describe, expect, it, vi } from "vitest";
import { createRenderer, ref } from "vue";

import { useSearchSuggestions } from "./useSearchSuggestions";
import { loadAutocompleteSuggestions } from "~/api/autocomplete";
import { requestHistory } from "~/widgets/search/history";
import type { SearchEngine } from "~shared/search";

vi.mock("~/api/autocomplete", () => ({ loadAutocompleteSuggestions: vi.fn() }));
vi.mock("~/widgets/search/history", () => ({ requestHistory: vi.fn() }));

const cleanups: (() => void)[] = [];

afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
  vi.useRealTimers();
  vi.resetAllMocks();
});

function mountSuggestions() {
  vi.useFakeTimers();
  vi.mocked(requestHistory).mockResolvedValue({
    available: false,
    matches: [],
  });

  const query = ref("");
  const widgetId = ref("search-test");
  const enabled = ref(true);
  const composing = ref(false);
  const engine = ref<SearchEngine>({
    id: "google",
    name: "Google",
    urlTemplate: "https://google.com/search?q={query}",
    suggestionUrlTemplate: "https://provider.example/?q={query}",
  });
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
  let suggestions!: ReturnType<typeof useSearchSuggestions>;
  const app = renderer.createApp({
    setup() {
      suggestions = useSearchSuggestions(
        () => query.value,
        () => widgetId.value,
        () => engine.value,
        () => enabled.value,
        () => composing.value,
      );
      return () => null;
    },
  });

  app.mount({});
  cleanups.push(() => app.unmount());

  return {
    ...suggestions,
    query,
    widgetId,
    engine,
    enabled,
    composing,
    unmount: () => app.unmount(),
  };
}

describe("Search autocomplete", () => {
  it("loads provider phrases and supports keyboard selection", async () => {
    vi.mocked(loadAutocompleteSuggestions).mockResolvedValue([
      "cats food",
      "cats sleep",
    ]);

    const control = mountSuggestions();

    control.query.value = "cats";
    await vi.advanceTimersByTimeAsync(100);
    expect(loadAutocompleteSuggestions).toHaveBeenCalledWith(
      "search-test",
      "google",
      "cats",
      expect.any(AbortSignal),
    );

    expect(
      control.results.value.map((entry) =>
        entry.kind === "autocomplete" ? entry.query : entry.url,
      ),
    ).toEqual(["cats food", "cats sleep"]);
    expect(control.selectedIndex.value).toBe(0);
    control.moveSuggestionSelection(1);
    expect(control.selectedIndex.value).toBe(1);
  });

  it("reloads only when query-relevant engine settings or widget identity change", async () => {
    vi.mocked(loadAutocompleteSuggestions).mockResolvedValue(["cats food"]);

    const control = mountSuggestions();

    control.query.value = "cats";
    await vi.advanceTimersByTimeAsync(100);
    control.engine.value.name = "Renamed engine";
    control.engine.value.urlTemplate = "https://other.example/search?q={query}";
    await vi.advanceTimersByTimeAsync(100);
    expect(loadAutocompleteSuggestions).toHaveBeenCalledTimes(1);
    expect(requestHistory).toHaveBeenCalledTimes(1);
    control.engine.value.suggestionUrlTemplate =
      "https://other.example/suggest?q={query}";
    await vi.advanceTimersByTimeAsync(100);
    expect(loadAutocompleteSuggestions).toHaveBeenCalledTimes(2);
    control.widgetId.value = "other-search";
    await vi.advanceTimersByTimeAsync(100);
    expect(loadAutocompleteSuggestions).toHaveBeenLastCalledWith(
      "other-search",
      "google",
      "cats",
      expect.any(AbortSignal),
    );
    expect(loadAutocompleteSuggestions).toHaveBeenCalledTimes(3);
    expect(requestHistory).toHaveBeenCalledTimes(3);
  });

  it("does not send the reserved !! prefix to autocomplete providers", async () => {
    const control = mountSuggestions();

    control.query.value = "!! cats";
    await vi.advanceTimersByTimeAsync(100);
    expect(control.results.value).toEqual([]);
    expect(loadAutocompleteSuggestions).not.toHaveBeenCalled();
    control.query.value = "!!";
    await vi.advanceTimersByTimeAsync(200);
    expect(control.results.value).toEqual([]);
    expect(loadAutocompleteSuggestions).not.toHaveBeenCalled();
  });

  it("recovers after a provider failure on the next query", async () => {
    vi.mocked(loadAutocompleteSuggestions)
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(["dogs food"]);

    const control = mountSuggestions();

    control.query.value = "cats";
    await vi.advanceTimersByTimeAsync(100);
    expect(control.results.value).toEqual([]);
    expect(control.autocompleteStatus.value).toBe("unavailable");
    control.query.value = "dogs";
    await vi.advanceTimersByTimeAsync(100);
    expect(control.results.value.map((entry) => entry.title)).toEqual([
      "dogs food",
    ]);
  });

  it("cancels stale autocomplete and blocks composition, edit/preview and disabled provider requests", async () => {
    let finishFirst!: (values: string[]) => void;

    vi.mocked(loadAutocompleteSuggestions)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishFirst = resolve;
          }),
      )
      .mockResolvedValue(["current"]);

    const control = mountSuggestions();

    control.query.value = "first";
    await vi.advanceTimersByTimeAsync(100);

    const firstSignal = vi.mocked(loadAutocompleteSuggestions).mock
      .calls[0]![3];

    control.query.value = "second";
    expect(firstSignal.aborted).toBe(true);
    finishFirst(["stale"]);
    await vi.advanceTimersByTimeAsync(100);
    expect(control.results.value.map((entry) => entry.title)).toEqual([
      "current",
    ]);
    control.dismissSuggestions();
    expect(control.results.value).toEqual([]);
    control.enabled.value = false;
    control.query.value = "edit";
    await vi.advanceTimersByTimeAsync(200);
    control.composing.value = true;
    control.enabled.value = true;
    await vi.advanceTimersByTimeAsync(200);
    delete control.engine.value.suggestionUrlTemplate;
    control.composing.value = false;
    await vi.advanceTimersByTimeAsync(200);
    expect(loadAutocompleteSuggestions).toHaveBeenCalledTimes(2);
    control.unmount();
  });

  it("puts one history result before provider phrases and requests five only for !!", async () => {
    const control = mountSuggestions();

    vi.mocked(requestHistory).mockResolvedValue({
      available: true,
      matches: [{ title: "History result", url: "https://example.com/" }],
    });

    vi.mocked(loadAutocompleteSuggestions).mockResolvedValue([
      "provider phrase",
    ]);
    control.query.value = "example";
    await vi.advanceTimersByTimeAsync(100);
    expect(requestHistory).toHaveBeenLastCalledWith(
      "example",
      1,
      expect.any(AbortSignal),
    );

    expect(control.results.value.map((entry) => entry.kind)).toEqual([
      "history",
      "autocomplete",
    ]);
    control.query.value = "!! example";
    await vi.advanceTimersByTimeAsync(100);
    expect(requestHistory).toHaveBeenLastCalledWith(
      "example",
      5,
      expect.any(AbortSignal),
    );

    expect(control.results.value.map((entry) => entry.kind)).toEqual([
      "history",
    ]);
    expect(loadAutocompleteSuggestions).toHaveBeenCalledTimes(1);
  });

  it("preserves a manually selected provider phrase when history arrives later", async () => {
    const control = mountSuggestions();
    let finishHistory!: (
      response: Awaited<ReturnType<typeof requestHistory>>,
    ) => void;

    vi.mocked(requestHistory).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishHistory = resolve;
        }),
    );

    vi.mocked(loadAutocompleteSuggestions).mockResolvedValue([
      "first phrase",
      "selected phrase",
    ]);
    control.query.value = "example";
    await vi.advanceTimersByTimeAsync(100);
    control.moveSuggestionSelection(1);
    finishHistory({
      available: true,
      matches: [{ title: "History", url: "https://example.com/" }],
    });
    await Promise.resolve();
    expect(control.selectedIndex.value).toBe(2);
    expect(control.results.value[control.selectedIndex.value]?.title).toBe(
      "selected phrase",
    );
  });

  it("ignores late history after a query changes, dismissal or unmount", async () => {
    const control = mountSuggestions();
    let finishHistory!: (
      response: Awaited<ReturnType<typeof requestHistory>>,
    ) => void;

    vi.mocked(requestHistory).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishHistory = resolve;
        }),
    );
    vi.mocked(loadAutocompleteSuggestions).mockResolvedValue([]);
    control.query.value = "old";
    await vi.advanceTimersByTimeAsync(100);
    control.query.value = "current";
    await vi.advanceTimersByTimeAsync(100);
    control.dismissSuggestions();
    finishHistory({
      available: true,
      matches: [{ title: "Stale", url: "https://example.com/" }],
    });
    await Promise.resolve();
    expect(control.results.value).toEqual([]);
    control.unmount();
    expect(control.results.value).toEqual([]);
  });
});
