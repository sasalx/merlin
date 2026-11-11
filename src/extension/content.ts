// Standalone content-script entry: no module imports or page DOM access.
void browser.storage.local.get("homepageUrl").then((settings) => {
  let configuredOrigin: string;

  try {
    configuredOrigin = new URL(String(settings.homepageUrl)).origin;
  } catch {
    return;
  }
  if (window.location.origin !== configuredOrigin || window.top !== window) {
    return;
  }
  window.addEventListener("message", (event: MessageEvent<unknown>) => {
    const message = event.data;

    if (
      event.source !== window ||
      event.origin !== configuredOrigin ||
      !message ||
      typeof message !== "object" ||
      !("channel" in message) ||
      message.channel !== "merlin:history" ||
      !("type" in message) ||
      message.type !== "query" ||
      !("requestId" in message) ||
      typeof message.requestId !== "string" ||
      message.requestId.length > 80 ||
      !("query" in message) ||
      typeof message.query !== "string" ||
      !message.query.trim() ||
      message.query.length > 120 ||
      !("limit" in message) ||
      (message.limit !== 1 && message.limit !== 5)
    ) {
      return;
    }

    const request = {
      channel: "merlin:history",
      type: "query",
      requestId: message.requestId,
      query: message.query,
      limit: message.limit,
    };

    void browser.runtime
      .sendMessage(request)
      .then((response: unknown) => {
        if (response) {
          window.postMessage(response, configuredOrigin);
        }
      })
      .catch(() => {
        window.postMessage(
          {
            channel: "merlin:history",
            type: "results",
            requestId: request.requestId,
            available: false,
            matches: [],
          },
          configuredOrigin,
        );
      });
  });
});
