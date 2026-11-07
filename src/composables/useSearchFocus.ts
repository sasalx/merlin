import {
  inject,
  type InjectionKey,
  onBeforeUnmount,
  onMounted,
  provide,
  type Ref,
} from "vue";

type SearchShortcutHandler = (event: KeyboardEvent) => void;
interface SearchFocusScope {
  handlers: Set<SearchShortcutHandler>;
}
export const searchFocusScopeKey: InjectionKey<SearchFocusScope> =
  Symbol("searchFocusScope");

export function provideSearchFocusScope() {
  const handlers = new Set<SearchShortcutHandler>();

  provide(searchFocusScopeKey, { handlers });

  function handleSearchShortcut(event: KeyboardEvent): void {
    for (const handler of handlers) {
      handler(event);
      if (event.defaultPrevented) {
        break;
      }
    }
  }

  return { handleSearchShortcut };
}

export function useSearchFocus(
  input: Readonly<Ref<HTMLInputElement | null>>,
  autofocusEnabled: () => boolean,
  shortcutEnabled: () => boolean,
) {
  const scope = inject(searchFocusScopeKey);

  function isVisible(): boolean {
    if (!input.value || input.value.disabled) {
      return false;
    }

    const rectangle = input.value.getBoundingClientRect();

    return (
      rectangle.width > 0 &&
      rectangle.height > 0 &&
      rectangle.bottom > 0 &&
      rectangle.top < window.innerHeight
    );
  }

  function focusSearchWithShortcut(event: KeyboardEvent): void {
    if (
      !shortcutEnabled() ||
      !isVisible() ||
      event.defaultPrevented ||
      event.key !== "s" ||
      event.repeat ||
      event.isComposing ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.shiftKey ||
      event
        .composedPath()
        .some(
          (target) =>
            target instanceof HTMLElement &&
            (target.isContentEditable ||
              ["INPUT", "TEXTAREA", "SELECT", "BUTTON", "A", "DIALOG"].includes(
                target.tagName,
              ) ||
              ["textbox", "combobox", "dialog"].includes(
                target.getAttribute("role") ?? "",
              )),
        )
    ) {
      return;
    }
    event.preventDefault();
    input.value?.focus();
  }

  onMounted(() => {
    scope?.handlers.add(focusSearchWithShortcut);
    if (autofocusEnabled() && isVisible()) {
      input.value?.focus({ preventScroll: true });
    }
  });
  onBeforeUnmount(() => scope?.handlers.delete(focusSearchWithShortcut));
}
