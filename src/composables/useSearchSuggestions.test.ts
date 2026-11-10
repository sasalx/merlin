import { afterEach, describe, expect, it, vi } from "vitest";
import { createRenderer, ref } from "vue";

import { useSearchSuggestions } from "./useSearchSuggestions";
import { loadAutocompleteSuggestions } from "~/api/autocomplete";
import type { SearchEngine } from "~shared/search";

vi.mock("~/api/autocomplete", () => ({ loadAutocompleteSuggestions: vi.fn() }));

const cleanups: (() => void)[] = [];

afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup());
  vi.useRealTimers();
  vi.resetAllMocks();
});

function mountSuggestions() {
  vi.useFakeTimers();

  const query = ref("");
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
        () => "search-test",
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

    expect(control.results.value.map((entry) => entry.query)).toEqual([
      "cats food",
      "cats sleep",
    ]);
    expect(control.selectedIndex.value).toBe(0);
    control.moveSuggestionSelection(1);
    expect(control.selectedIndex.value).toBe(1);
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
});
