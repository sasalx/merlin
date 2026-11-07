import { afterEach, describe, expect, it, vi } from "vitest";
import { createRenderer, shallowRef } from "vue";

import { searchFocusScopeKey, useSearchFocus } from "./useSearchFocus";

const cleanupCallbacks: (() => void)[] = [];

afterEach(() => {
  cleanupCallbacks.splice(0).forEach((cleanup) => cleanup());
  vi.unstubAllGlobals();
});

function mountSearchFocus(
  options: {
    autofocus?: boolean;
    shortcut?: boolean;
    disabled?: boolean;
    offscreen?: boolean;
  } = {},
) {
  const handlers = new Set<(event: KeyboardEvent) => void>();
  const input = {
    disabled: options.disabled ?? false,
    focus: vi.fn(),
    getBoundingClientRect: () => ({
      width: 300,
      height: 44,
      top: options.offscreen ? 2000 : 0,
      bottom: options.offscreen ? 2044 : 44,
    }),
  };

  vi.stubGlobal("window", { innerHeight: 900 });
  vi.stubGlobal(
    "HTMLElement",
    class {
      tagName = "DIV";
      isContentEditable = false;
      getAttribute() {
        return null;
      }
    },
  );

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
      useSearchFocus(
        shallowRef(input as unknown as HTMLInputElement),
        () => options.autofocus ?? false,
        () => options.shortcut ?? false,
      );
      return () => null;
    },
  });

  app.provide(searchFocusScopeKey, {
    handlers,
  });
  app.mount({});
  cleanupCallbacks.push(() => app.unmount());

  function pressKey(properties: Partial<KeyboardEvent> = {}) {
    const event = new Event("keydown", { cancelable: true });

    Object.defineProperties(
      event,
      Object.fromEntries(
        Object.entries({ key: "s", ...properties }).map(([name, value]) => [
          name,
          { value },
        ]),
      ),
    );

    Object.defineProperty(event, "composedPath", {
      value: () => (properties.target ? [properties.target] : []),
    });
    for (const handler of handlers) {
      handler(event as KeyboardEvent);
    }
    return event;
  }

  return { input, pressKey, unmount: () => app.unmount() };
}

describe("Search focus", () => {
  it("focuses on mount only when opted in and the input is visible and enabled", () => {
    expect(mountSearchFocus().input.focus).not.toHaveBeenCalled();
    expect(
      mountSearchFocus({ autofocus: true }).input.focus,
    ).toHaveBeenCalledOnce();

    expect(
      mountSearchFocus({ autofocus: true, disabled: true }).input.focus,
    ).not.toHaveBeenCalled();

    expect(
      mountSearchFocus({ autofocus: true, offscreen: true }).input.focus,
    ).not.toHaveBeenCalled();
  });

  it("handles plain s only while enabled and unregisters from its Vue scope on unmount", () => {
    const control = mountSearchFocus({ shortcut: true });

    for (const properties of [
      { key: "a" },
      { ctrlKey: true },
      { metaKey: true },
      { altKey: true },
      { shiftKey: true },
      { repeat: true },
      { isComposing: true },
    ]) {
      expect(control.pressKey(properties).defaultPrevented).toBe(false);
    }
    expect(control.input.focus).not.toHaveBeenCalled();
    expect(control.pressKey().defaultPrevented).toBe(true);
    expect(control.input.focus).toHaveBeenCalledOnce();
    control.unmount();
    control.pressKey();
    expect(control.input.focus).toHaveBeenCalledOnce();
  });

  it("leaves typing, disabled shortcuts and hidden/disabled inputs alone", () => {
    const control = mountSearchFocus({ shortcut: true });
    const typingTarget = new HTMLElement();

    Object.defineProperty(typingTarget, "tagName", { value: "INPUT" });
    control.pressKey({ target: typingTarget });
    expect(control.input.focus).not.toHaveBeenCalled();
    expect(mountSearchFocus().pressKey().defaultPrevented).toBe(false);
    expect(
      mountSearchFocus({ shortcut: true, disabled: true }).pressKey()
        .defaultPrevented,
    ).toBe(false);

    expect(
      mountSearchFocus({ shortcut: true, offscreen: true }).pressKey()
        .defaultPrevented,
    ).toBe(false);
  });
});
