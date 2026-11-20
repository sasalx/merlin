import { type FeedSnapshot, isValidFeedSnapshot } from "~shared/feeds";

export async function loadFeedSnapshot(
  feedId: string,
  signal: AbortSignal,
): Promise<FeedSnapshot> {
  const response = await fetch(`/api/feeds/${encodeURIComponent(feedId)}`, {
    signal,
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
  });

  if (
    !response.ok ||
    !response.headers.get("content-type")?.startsWith("application/json")
  ) {
    throw new Error("Feed is unavailable.");
  }

  const payload: unknown = await response.json();

  if (!isValidFeedSnapshot(payload)) {
    throw new Error("Feed response is invalid.");
  }
  return payload;
}
