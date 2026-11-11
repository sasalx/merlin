export const historyChannel = "merlin:history";
export const historyTextLimit = 120;

export interface HistoryMatch {
  title: string;
  url: string;
}

export interface HistoryRequest {
  channel: typeof historyChannel;
  type: "query";
  requestId: string;
  query: string;
  limit: 1 | 5;
}

export interface HistoryResponse {
  channel: typeof historyChannel;
  type: "results";
  requestId: string;
  available: boolean;
  matches: HistoryMatch[];
}

export function parseHistoryUrl(value: unknown): URL | undefined {
  if (typeof value !== "string" || !value || value.length > historyTextLimit) {
    return undefined;
  }
  try {
    const url = new URL(value);

    if (
      ["http:", "https:"].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      url.href.length <= historyTextLimit
    ) {
      return url;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function isHistoryEnvelope(value: unknown): value is Record<string, unknown> {
  return Boolean(
    value &&
    typeof value === "object" &&
    "channel" in value &&
    value.channel === historyChannel &&
    "requestId" in value &&
    typeof value.requestId === "string" &&
    value.requestId.length > 0 &&
    value.requestId.length <= 80,
  );
}

export function isHistoryRequest(value: unknown): value is HistoryRequest {
  return (
    isHistoryEnvelope(value) &&
    value.type === "query" &&
    typeof value.query === "string" &&
    value.query.trim().length > 0 &&
    value.query.length <= historyTextLimit &&
    (value.limit === 1 || value.limit === 5)
  );
}

export function isHistoryResponse(value: unknown): value is HistoryResponse {
  return (
    isHistoryEnvelope(value) &&
    value.type === "results" &&
    typeof value.available === "boolean" &&
    Array.isArray(value.matches) &&
    value.matches.length <= 5 &&
    value.matches.every((entry: unknown) =>
      Boolean(
        entry &&
        typeof entry === "object" &&
        "title" in entry &&
        typeof entry.title === "string" &&
        entry.title.length <= historyTextLimit &&
        "url" in entry &&
        parseHistoryUrl(entry.url),
      ),
    )
  );
}
