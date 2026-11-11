import { readExtensionSettings } from "./settings.ts";

// Match the supplied extension: start storage/tab lookups together, then replace
// the override tab only after Firefox has created the destination successfully.
void Promise.all([
  browser.storage.local.get(["homepageUrl", "useAsNewTab"]),
  browser.tabs.getCurrent(),
])
  .then(async ([stored, tab]) => {
    const settings = readExtensionSettings(stored);

    if (!settings?.useAsNewTab || tab?.id === undefined) {
      return;
    }

    const replacement = await browser.tabs.create({
      url: settings.homepageUrl,
      active: true,
      windowId: tab.windowId,
      index: tab.index,
    });

    if (replacement.id !== undefined) {
      await browser.tabs.remove(tab.id);
    }
  })
  .catch(() => {
    void browser.runtime.openOptionsPage();
  });
