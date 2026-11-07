import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRenderer, defineComponent, ref, shallowRef } from "vue";

import { useWidget } from "~/composables/useWidget";
import type { WidgetLoader, WidgetModule } from "~/widgets/registry";

const content = defineComponent({ render: () => null });
const observers: VisibilityObserver[] = [];
const cleanup: Array<() => void> = [];

class VisibilityObserver {
  observe = vi.fn();
  disconnect = vi.fn();
  constructor(private callback: IntersectionObserverCallback) {
    observers.push(this);
  }
  setVisible(visible: boolean): void {
    this.callback(
      [{ isIntersecting: visible } as IntersectionObserverEntry],
      this as unknown as IntersectionObserver,
    );
  }
}

function mountWidget(loader: WidgetLoader | undefined, active = true) {
  const loaderRef = shallowRef(loader);
  const activeRef = ref(active);
  const target = ref<HTMLElement | null>({} as HTMLElement);
  let widget!: ReturnType<typeof useWidget>;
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
      widget = useWidget(
        () => loaderRef.value,
        () => activeRef.value,
        target,
      );
      return () => null;
    },
  });

  app.mount({});

  let mounted = true;
  const unmount = () => {
    if (mounted) {
      mounted = false;
      app.unmount();
    }
  };

  cleanup.push(unmount);
  return { widget, loaderRef, activeRef, observer: observers.at(-1)!, unmount };
}

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", VisibilityObserver);
});

afterEach(() => {
  cleanup.splice(0).forEach((unmount) => unmount());
  observers.length = 0;
  vi.unstubAllGlobals();
});

describe("Independent widget lifecycle", () => {
  it("defers code and data until visible and active", async () => {
    const loadData = vi.fn().mockResolvedValue("ready");
    const loader = vi.fn().mockResolvedValue({ component: content, loadData });
    const instance = mountWidget(loader, false);

    expect(loader).not.toHaveBeenCalled();
    instance.observer.setVisible(true);
    expect(loader).not.toHaveBeenCalled();
    instance.activeRef.value = true;
    await vi.waitFor(() => expect(instance.widget.state.value).toBe("ready"));
    expect(loader).toHaveBeenCalledOnce();
    expect(loadData).toHaveBeenCalledOnce();
    instance.observer.setVisible(false);
    instance.observer.setVisible(true);
    expect(loader).toHaveBeenCalledOnce();
  });

  it("keeps fast, slow and failing widgets independent", async () => {
    let completeSlow: (value: string) => void = () => {};
    const fast = mountWidget(async () => ({
      component: content,
      loadData: async () => "fast",
    }));
    const slow = mountWidget(async () => ({
      component: content,
      loadData: () =>
        new Promise<string>((resolve) => {
          completeSlow = resolve;
        }),
    }));
    const failing = mountWidget(async () => {
      throw new Error("Chunk failed");
    });

    [fast, slow, failing].forEach((instance) =>
      instance.observer.setVisible(true),
    );
    await vi.waitFor(() => expect(fast.widget.state.value).toBe("ready"));
    expect(slow.widget.state.value).toBe("loading");
    expect(failing.widget.state.value).toBe("error");
    expect(fast.widget.data.value).toBe("fast");
    completeSlow("slow");
    await vi.waitFor(() => expect(slow.widget.data.value).toBe("slow"));
  });

  it("does not start data loading after deletion during module import", async () => {
    let finishImport: (module: WidgetModule) => void = () => {};
    const loader = vi.fn(
      () =>
        new Promise<WidgetModule>((resolve) => {
          finishImport = resolve;
        }),
    );
    const loadData = vi.fn().mockResolvedValue("late");
    const instance = mountWidget(loader);

    instance.observer.setVisible(true);
    instance.unmount();
    finishImport({ component: content, loadData });
    await Promise.resolve();
    expect(loadData).not.toHaveBeenCalled();
    expect(instance.widget.state.value).toBe("idle");
    expect(instance.observer.disconnect).toHaveBeenCalledOnce();
    instance.observer.setVisible(true);
    expect(loader).toHaveBeenCalledOnce();
  });

  it("aborts data work on deletion and ignores data that resolves anyway", async () => {
    let complete: (value: string) => void = () => {};
    const loadData = vi.fn<(signal: AbortSignal) => Promise<string>>(
      () =>
        new Promise<string>((resolve) => {
          complete = resolve;
        }),
    );
    const instance = mountWidget(async () => ({
      component: content,
      loadData,
    }));

    instance.observer.setVisible(true);
    await vi.waitFor(() => expect(loadData).toHaveBeenCalledOnce());

    const signal = loadData.mock.calls[0]![0];

    instance.unmount();
    expect(signal.aborted).toBe(true);
    complete("stale");
    await Promise.resolve();
    expect(instance.widget.data.value).toBeUndefined();
  });

  it("cancels old work on edit and cannot replace the new widget with late results", async () => {
    let complete: (value: string) => void = () => {};
    const previousData = vi.fn<(signal: AbortSignal) => Promise<string>>(
      () =>
        new Promise<string>((resolve) => {
          complete = resolve;
        }),
    );
    const instance = mountWidget(async () => ({
      component: content,
      loadData: previousData,
    }));

    instance.observer.setVisible(true);
    await vi.waitFor(() => expect(previousData).toHaveBeenCalledOnce());
    instance.loaderRef.value = async () => ({
      component: content,
      loadData: async () => "new",
    });
    await vi.waitFor(() => expect(instance.widget.data.value).toBe("new"));
    expect(previousData.mock.calls[0]![0].aborted).toBe(true);
    complete("old");
    await Promise.resolve();
    expect(instance.widget.data.value).toBe("new");
  });

  it("deactivation cancels loading and activation starts fresh work", async () => {
    const loadData = vi.fn().mockResolvedValue("ready");
    const instance = mountWidget(async () => ({
      component: content,
      loadData,
    }));

    instance.observer.setVisible(true);
    instance.activeRef.value = false;
    await Promise.resolve();
    expect(loadData).not.toHaveBeenCalled();
    expect(instance.widget.state.value).toBe("idle");
    instance.activeRef.value = true;
    await vi.waitFor(() => expect(instance.widget.state.value).toBe("ready"));
    expect(loadData).toHaveBeenCalledOnce();
  });

  it("retries a failed load independently", async () => {
    const loader = vi
      .fn<WidgetLoader>()
      .mockRejectedValueOnce(new Error("Unavailable"))
      .mockResolvedValue({
        component: content,
        loadData: async () => "recovered",
      });
    const instance = mountWidget(loader);

    instance.observer.setVisible(true);
    await vi.waitFor(() => expect(instance.widget.state.value).toBe("error"));
    await instance.widget.reloadWidget();
    expect(instance.widget.state.value).toBe("ready");
    expect(instance.widget.data.value).toBe("recovered");
    instance.widget.reportWidgetError();
    expect(instance.widget.state.value).toBe("error");
    expect(instance.widget.component.value).toBeUndefined();
  });

  it("handles an unsupported type as a local error only when activated", async () => {
    const instance = mountWidget(undefined);

    expect(instance.widget.state.value).toBe("idle");
    instance.observer.setVisible(true);
    await vi.waitFor(() => expect(instance.widget.state.value).toBe("error"));
  });
});
