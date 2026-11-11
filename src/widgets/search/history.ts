import {
  historyChannel,
  type HistoryMatch,
  isHistoryResponse,
} from "~shared/history";

export function requestHistory(
  query: string,
  limit: 1 | 5,
  signal: AbortSignal,
): Promise<{ available: boolean; matches: HistoryMatch[] }> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve({ available: false, matches: [] });
      return;
    }

    const requestId = Array.from(
      crypto.getRandomValues(new Uint8Array(16)),
      (byte) => byte.toString(16).padStart(2, "0"),
    ).join("");
    const deadline = setTimeout(() => finish(false, []), 1200);

    function finish(available: boolean, matches: HistoryMatch[]): void {
      clearTimeout(deadline);
      window.removeEventListener("message", receiveHistory);
      signal.removeEventListener("abort", cancelHistory);
      resolve({ available, matches: available ? matches.slice(0, limit) : [] });
    }

    function receiveHistory(event: MessageEvent<unknown>): void {
      if (
        event.source === window &&
        event.origin === window.location.origin &&
        isHistoryResponse(event.data) &&
        event.data.requestId === requestId
      ) {
        finish(event.data.available, event.data.matches);
      }
    }

    function cancelHistory(): void {
      finish(false, []);
    }

    window.addEventListener("message", receiveHistory);
    signal.addEventListener("abort", cancelHistory, { once: true });
    window.postMessage(
      { channel: historyChannel, type: "query", requestId, query, limit },
      window.location.origin,
    );
  });
}
