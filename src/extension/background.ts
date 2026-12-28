import {
  historyChannel,
  type HistoryResponse,
  isHistoryRequest,
} from "../../shared/history.ts";
import { historyCandidateLimit, rankHistoryMatches } from "./history.ts";
import {
  homepagePermissionPattern,
  isHomepageFrame,
  readExtensionSettings,
} from "./settings.ts";

async function registerHomepageBridge(): Promise<void> {
  const settings = readExtensionSettings(
    await browser.storage.local.get(["homepageUrl", "useAsNewTab"]),
  );
  const registered = await browser.scripting.getRegisteredContentScripts({
    ids: ["merlin-history"],
  });
  const requestedPattern = settings
    ? homepagePermissionPattern(settings.homepageUrl)
    : undefined;
  const pattern =
    requestedPattern &&
    (await browser.permissions.contains({
      origins: [requestedPattern],
    }))
      ? requestedPattern
      : undefined;

  if (
    pattern &&
    registered.length === 1 &&
    registered[0]?.matches?.length === 1 &&
    registered[0].matches[0] === pattern
  ) {
    return;
  }

  if (registered.length) {
    await browser.scripting.unregisterContentScripts({
      ids: ["merlin-history"],
    });
  }
  if (pattern) {
    await browser.scripting.registerContentScripts([
      {
        id: "merlin-history",
        matches: [pattern],
        js: ["content.js"],
        runAt: "document_start",
        allFrames: false,
        persistAcrossSessions: true,
      },
    ]);
  }
}

let registration = Promise.resolve();

function refreshHomepageRegistration(): Promise<void> {
  registration = registration.catch(() => {}).then(registerHomepageBridge);
  return registration;
}

let activeQueries = 0;

async function handleExtensionMessage(
  message: unknown,
  sender: browser.runtime.MessageSender,
): Promise<HistoryResponse | { configured: boolean } | undefined> {
  if (sender.id !== browser.runtime.id) {
    return undefined;
  }
  if (
    message &&
    typeof message === "object" &&
    "type" in message &&
    message.type === "configure" &&
    sender.url === browser.runtime.getURL("options.html")
  ) {
    await refreshHomepageRegistration();
    return { configured: true };
  }
  if (!isHistoryRequest(message)) {
    return undefined;
  }

  const unavailable: HistoryResponse = {
    channel: historyChannel,
    type: "results",
    requestId: message.requestId,
    available: false,
    matches: [],
  };

  if (sender.tab?.incognito !== false) {
    return unavailable;
  }

  const settings = readExtensionSettings(
    await browser.storage.local.get(["homepageUrl", "useAsNewTab"]),
  );

  if (
    !settings ||
    !isHomepageFrame(
      settings.homepageUrl,
      sender.url,
      sender.frameId,
      sender.tab.id,
    ) ||
    !(await browser.permissions.contains({
      origins: [homepagePermissionPattern(settings.homepageUrl)],
    }))
  ) {
    return unavailable;
  }
  if (activeQueries >= 8) {
    return unavailable;
  }
  activeQueries++;
  try {
    const candidates = await browser.history.search({
      text: message.query,
      startTime: 0,
      maxResults: historyCandidateLimit,
    });

    return {
      ...unavailable,
      available: true,
      matches: rankHistoryMatches(message.query, candidates, message.limit),
    };
  } catch {
    return unavailable;
  } finally {
    activeQueries--;
  }
}

// Register event handlers synchronously so the first click also wakes the background.
browser.action.onClicked.addListener(() => browser.runtime.openOptionsPage());
browser.runtime.onMessage.addListener(handleExtensionMessage);
browser.runtime.onInstalled.addListener((details) => {
  void refreshHomepageRegistration();
  if (details.reason === "install") {
    void browser.runtime.openOptionsPage();
  }
});
browser.runtime.onStartup.addListener(() => {
  void refreshHomepageRegistration();
});
browser.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.homepageUrl) {
    void refreshHomepageRegistration();
  }
});
browser.permissions.onRemoved.addListener(() => {
  void refreshHomepageRegistration();
});
