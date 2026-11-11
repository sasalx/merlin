import { afterEach, describe, expect, it, vi } from "vitest";

import { historyChannel, isHistoryRequest } from "../../../shared/history.ts";
import { requestHistory } from "./history.ts";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function createMessageWindow() {
  vi.useFakeTimers();

  const messageWindow = Object.assign(new EventTarget(), {
    location: { origin: "http://homepage.test" },
    postMessage: vi.fn<(message: unknown, origin: string) => void>(),
  });

  vi.stubGlobal("window", messageWindow);
  return messageWindow;
}

function sendHistoryResponse(
  target: EventTarget,
  response: unknown,
  origin: string,
  source: object,
): void {
  const event = new Event("message");

  Object.defineProperties(event, {
    data: { value: response },
    origin: { value: origin },
    source: { value: source },
  });
  target.dispatchEvent(event);
}

describe("Homepage history messaging", () => {
  it("accepts only the current request from the same window and exact origin", async () => {
    const messageWindow = createMessageWindow();
    const controller = new AbortController();
    const settled = vi.fn();
    const result = requestHistory("example", 1, controller.signal);
    const request = messageWindow.postMessage.mock.calls[0]![0];

    expect(isHistoryRequest(request)).toBe(true);
    if (!isHistoryRequest(request)) {
      throw new Error("Expected a valid history query.");
    }
    void result.then(settled);

    const response = {
      channel: historyChannel,
      type: "results",
      requestId: request.requestId,
      available: true,
      matches: [{ title: "Example", url: "https://example.com/" }],
    };

    sendHistoryResponse(
      messageWindow,
      response,
      "https://untrusted.example",
      messageWindow,
    );

    sendHistoryResponse(
      messageWindow,
      response,
      messageWindow.location.origin,
      {},
    );

    sendHistoryResponse(
      messageWindow,
      { ...response, requestId: "other-widget" },
      messageWindow.location.origin,
      messageWindow,
    );

    sendHistoryResponse(
      messageWindow,
      { ...response, matches: [{ title: "Bad", url: "javascript:alert(1)" }] },
      messageWindow.location.origin,
      messageWindow,
    );
    await Promise.resolve();
    expect(settled).not.toHaveBeenCalled();
    sendHistoryResponse(
      messageWindow,
      response,
      messageWindow.location.origin,
      messageWindow,
    );

    expect(await result).toEqual({
      available: true,
      matches: response.matches,
    });
  });

  it("returns an unavailable result when the extension is absent", async () => {
    createMessageWindow();

    const result = requestHistory("example", 5, new AbortController().signal);

    await vi.advanceTimersByTimeAsync(1200);
    expect(await result).toEqual({ available: false, matches: [] });
  });

  it("cancels a pending request and never posts an already-aborted query", async () => {
    const messageWindow = createMessageWindow();
    const controller = new AbortController();
    const result = requestHistory("example", 5, controller.signal);

    controller.abort();
    expect(await result).toEqual({ available: false, matches: [] });
    messageWindow.postMessage.mockClear();
    expect(await requestHistory("cancelled", 5, controller.signal)).toEqual({
      available: false,
      matches: [],
    });
    expect(messageWindow.postMessage).not.toHaveBeenCalled();
  });
});
