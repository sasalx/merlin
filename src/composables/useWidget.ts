import {
  onBeforeUnmount,
  onMounted,
  type Ref,
  ref,
  shallowRef,
  watch,
} from "vue";

import { type WidgetLoader, type WidgetModule } from "~/widgets/registry";

export function useWidget(
  getLoader: () => WidgetLoader | undefined,
  isActive: () => boolean,
  container: Readonly<Ref<HTMLElement | null>>,
) {
  const state = ref<"idle" | "loading" | "ready" | "error">("idle");
  const component = shallowRef<WidgetModule["component"]>();
  const data = shallowRef<unknown>();
  let observer: IntersectionObserver | undefined;
  let activeRequest: AbortController | undefined;
  let visible = false;
  let mounted = false;

  function disposeWidget(): void {
    activeRequest?.abort();
    activeRequest = undefined;
    component.value = undefined;
    data.value = undefined;
    state.value = "idle";
  }

  async function loadWidget(): Promise<void> {
    if (!mounted || !visible || !isActive()) {
      return;
    }
    activeRequest?.abort();

    const request = new AbortController();
    const loader = getLoader();

    activeRequest = request;
    state.value = "loading";
    component.value = undefined;
    data.value = undefined;

    try {
      if (!loader) {
        throw new Error("Unsupported widget type.");
      }

      const module = await loader();

      if (activeRequest !== request || request.signal.aborted) {
        return;
      }

      const result = await module.loadData?.(request.signal);

      if (activeRequest !== request || request.signal.aborted) {
        return;
      }
      component.value = module.component;
      data.value = result;
      state.value = "ready";
    } catch {
      if (activeRequest === request && !request.signal.aborted) {
        state.value = "error";
      }
    }
  }

  function reportWidgetError(): void {
    activeRequest?.abort();
    activeRequest = undefined;
    component.value = undefined;
    data.value = undefined;
    state.value = "error";
  }

  watch(
    [getLoader, isActive],
    () => {
      disposeWidget();
      void loadWidget();
    },
    { flush: "sync" },
  );

  onMounted(() => {
    mounted = true;
    observer = new IntersectionObserver((entries) => {
      if (!mounted) {
        return;
      }
      visible = entries.some((entry) => entry.isIntersecting);
      if (visible && state.value === "idle") {
        void loadWidget();
      }
    });
    if (container.value) {
      observer.observe(container.value);
    }
  });

  onBeforeUnmount(() => {
    mounted = false;
    observer?.disconnect();
    disposeWidget();
  });

  return {
    state,
    component,
    data,
    reloadWidget: loadWidget,
    reportWidgetError,
  };
}
