import { parseHistoryUrl } from "../../shared/history.ts";

export interface ExtensionSettings {
  homepageUrl: string;
  useAsNewTab: boolean;
}

export function readExtensionSettings(
  value: Record<string, unknown>,
): ExtensionSettings | undefined {
  const url = parseHistoryUrl(value.homepageUrl);

  if (!url || typeof value.useAsNewTab !== "boolean") {
    return undefined;
  }
  return { homepageUrl: url.href, useAsNewTab: value.useAsNewTab };
}

export function homepagePermissionPattern(homepageUrl: string): string {
  const url = parseHistoryUrl(homepageUrl);

  if (!url) {
    throw new Error(
      "Enter an HTTP or HTTPS URL of up to 120 characters without credentials.",
    );
  }
  return `${url.protocol}//${url.hostname}/*`;
}

export function isHomepageFrame(
  homepageUrl: string,
  senderUrl: unknown,
  frameId: unknown,
  tabId: unknown,
): boolean {
  const homepage = parseHistoryUrl(homepageUrl);
  const sender = parseHistoryUrl(senderUrl);

  return Boolean(
    homepage &&
    sender &&
    homepage.origin === sender.origin &&
    frameId === 0 &&
    typeof tabId === "number" &&
    Number.isSafeInteger(tabId) &&
    tabId >= 0,
  );
}
